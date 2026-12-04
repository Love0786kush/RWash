// Copy this file into the Android/Flutter app as:
//   lib/services/rwash_notification_handler.dart
//
// pubspec.yaml dependencies needed:
//   firebase_messaging
//   flutter_local_notifications
//   intl
//
// main.dart, after Firebase.initializeApp():
//   await RwashNotificationHandler.initialize();
//   RwashNotificationHandler.onRoute = (route) {
//     // Navigator.of(context).pushNamed(route);
//   };
//
// Admin/web already send imageUrl, subtitle, liveClock and actionButtons in the
// FCM `data` payload. Android system notifications cannot draw custom buttons
// or a ticking clock by themselves, so this builds a local notification from
// that data and refreshes the clock every second while the app is running.

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:intl/intl.dart';

class RwashNotificationHandler {
  static const int _notificationId = 1100;
  static const String _channelId = 'rwash_bookings';
  static const String _supabaseUrl =
      'https://ehwmwqqetgcbswzyhwod.supabase.co';
  static const String _anonKey =
      'sb_publishable_AC6FbP4HzMhFnk6-HOZ16A_Zd7okp6T';

  static final FlutterLocalNotificationsPlugin _plugin =
      FlutterLocalNotificationsPlugin();
  static final Map<int, Timer> _clockTimers = <int, Timer>{};
  static final Map<int, Map<String, dynamic>> _payloads =
      <int, Map<String, dynamic>>{};

  /// Set in main.dart to open the right screen when a notification is tapped.
  static void Function(String route)? onRoute;

  static Future<void> initialize() async {
    const android = AndroidInitializationSettings('@mipmap/ic_launcher');
    await _plugin.initialize(
      const InitializationSettings(android: android),
      onDidReceiveNotificationResponse: _onTap,
    );

    await _plugin
        .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>()
        ?.createNotificationChannel(const AndroidNotificationChannel(
          _channelId,
          'RWash bookings',
          description: 'Booking and campaign updates',
          importance: Importance.max,
          playSound: true,
        ));

    FirebaseMessaging.onMessage.listen(_show);
    FirebaseMessaging.onMessageOpenedApp.listen(_handleOpened);
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    if (initial != null) _handleOpened(initial);
  }

  static void _handleOpened(RemoteMessage message) {
    final data = Map<String, dynamic>.from(message.data);
    final route = _route(data['deepLink']);
    _track(data, route);
    onRoute?.call(route);
  }

  static void _onTap(NotificationResponse response) {
    final id = int.tryParse(response.id.toString());
    final data = id != null ? (_payloads[id] ?? <String, dynamic>{}) : {};
    _clockTimers[id]?.cancel();
    _clockTimers.remove(id);

    if (response.actionIdentifier ==
        NotificationDismissedAction.actionIdentifier) {
      return;
    }
    final route = _route(response.payload ?? data['deepLink']);
    _track(data, route);
    onRoute?.call(route);
  }

  static Future<void> _show(RemoteMessage message) async {
    final data = Map<String, dynamic>.from(message.data);
    final id = _notificationId + (DateTime.now().millisecondsSinceEpoch % 1000);
    _payloads[id] = data;

    final title = message.notification?.title ??
        data['title']?.toString() ??
        'RWash';
    final body = message.notification?.body ?? data['body']?.toString() ?? '';
    final subtitle = data['subtitle']?.toString() ?? '';
    final liveClock = data['liveClock'] == true ||
        data['liveClock'].toString() == 'true';
    final imageUrl = data['imageUrl']?.toString();

    final imageBytes =
        imageUrl != null && imageUrl.startsWith('https://')
            ? await _fetchBytes(imageUrl)
            : null;
    final buttons = _buttons(data['actionButtons']);
    final route = _route(data['deepLink']);
    final firstBody = _body(subtitle, body, liveClock, data);

    await _plugin.show(
      id,
      title,
      firstBody,
      NotificationDetails(
        android: _details(
          subtitle: subtitle,
          body: firstBody,
          buttons: buttons,
          imageBytes: imageBytes,
          playSound: true,
        ),
      ),
      payload: route,
    );

    if (liveClock) {
      _clockTimers[id]?.cancel();
      _clockTimers[id] = Timer.periodic(const Duration(seconds: 1), (_) {
        final ticking = _body(subtitle, body, true, data, ticking: true);
        _plugin.show(
          id,
          title,
          ticking,
          NotificationDetails(
            android: _details(
              subtitle: subtitle,
              body: ticking,
              buttons: buttons,
              imageBytes: imageBytes,
              playSound: false,
            ),
          ),
          payload: route,
        );
      });
    }
  }

  static AndroidNotificationDetails _details({
    required String subtitle,
    required String body,
    required List<AndroidNotificationAction> buttons,
    Uint8List? imageBytes,
    required bool playSound,
  }) {
    return AndroidNotificationDetails(
      _channelId,
      'RWash bookings',
      channelDescription: 'Booking and campaign updates',
      importance: Importance.max,
      priority: Priority.max,
      playSound: playSound,
      icon: '@mipmap/ic_launcher',
      styleInformation: imageBytes != null
          ? BigPictureStyleInformation(
              BytesAndroidBitmap(imageBytes),
              contentTitle: subtitle.isNotEmpty ? subtitle : body,
              htmlFormatContentTitle: true,
              summaryText: body,
              htmlFormatSummaryText: true,
            )
          : BigTextStyleInformation(body),
      actions: buttons,
    );
  }

  static String _body(
    String subtitle,
    String body,
    bool liveClock,
    Map<String, dynamic> data, {
    bool ticking = false,
  }) {
    final clock = liveClock
        ? ticking
            ? DateFormat.Hms().format(DateTime.now())
            : data['clock12']?.toString() ??
                data['digitalClock']?.toString() ??
                DateFormat.Hms().format(DateTime.now())
        : '';
    final parts = <String>[
      if (subtitle.isNotEmpty) subtitle,
      if (clock.isNotEmpty) '⏰ $clock',
      if (body.isNotEmpty && !body.contains(subtitle)) body,
    ];
    return parts.join('\n');
  }

  static List<AndroidNotificationAction> _buttons(dynamic raw) {
    var list = raw;
    if (raw is String) {
      try {
        list = jsonDecode(raw);
      } catch (_) {
        list = <dynamic>[];
      }
    }
    if (list is! List) return <AndroidNotificationAction>[];

    return list.take(3).toList().asMap().entries.map((entry) {
      final b = Map<dynamic, dynamic>.from(entry.value as Map);
      final label = (b['label'] ?? b['text'] ?? 'Open').toString();
      final link = (b['deep_link'] ?? b['action_url'] ?? '').toString();
      final type = (b['action_type'] ?? 'deeplink').toString();
      if (type == 'dismiss' || link == 'dismiss') {
        return AndroidNotificationAction(
          'btn_${entry.key}',
          label,
          showsUserInterface: false,
          cancelNotification: true,
        );
      }
      return AndroidNotificationAction(
        'btn_${entry.key}',
        label,
        showsUserInterface: true,
      );
    }).toList();
  }

  static String _route(dynamic link) {
    final value = link?.toString().trim() ?? '';
    if (value.isEmpty) return '/book';
    if (value.startsWith('http://') || value.startsWith('https://')) {
      return value;
    }
    if (value.startsWith('/')) return value;
    if (value.toLowerCase() == 'rwash://bookings') return '/bookings';
    if (value.toLowerCase() == 'rwash://book') return '/book';
    final match = RegExp(r'^rwash://(.+)$', caseSensitive: false)
        .firstMatch(value);
    return match != null ? '/${match.group(1)}' : '/book';
  }

  static Future<Uint8List?> _fetchBytes(String url) async {
    try {
      final client = HttpClient();
      final request = await client.getUrl(Uri.parse(url));
      final response = await request.close();
      if (response.statusCode != 200) {
        client.close();
        return null;
      }
      final completer = Completer<Uint8List>();
      final bytes = <int>[];
      response.listen(
        bytes.addAll,
        onDone: () {
          client.close();
          completer.complete(Uint8List.fromList(bytes));
        },
        onError: (Object error) {
          client.close();
          completer.completeError(error);
        },
      );
      return await completer.future;
    } catch (_) {
      return null;
    }
  }

  static Future<void> _track(Map<String, dynamic> data, String action) async {
    final campaignId = data['campaignId'] ?? data['campaign_id'];
    if (campaignId == null) return;
    try {
      final client = HttpClient();
      final request = await client.postUrl(
        Uri.parse('$_supabaseUrl/functions/v1/track-notification'),
      );
      request.headers.set('Content-Type', 'application/json');
      request.headers.set('apikey', _anonKey);
      request.headers.set('Authorization', 'Bearer $_anonKey');
      request.write(jsonEncode(<String, dynamic>{
        'campaignId': campaignId.toString(),
        'action': action,
        'platform': 'app',
      }));
      final response = await request.close();
      await response.drain<void>();
      client.close();
    } catch (_) {
      // Tracking must never block the notification.
    }
  }
}
