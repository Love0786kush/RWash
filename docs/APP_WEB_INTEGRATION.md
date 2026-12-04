# RWash app + web integration

## 1. Registration dedupe (app + web)
Before creating ANY new account, call:

```http
POST https://ehwmwqqetgcbswzyhwod.supabase.co/functions/v1/check-registration
apikey: <publishable anon key>
Content-Type: application/json

{ "email": "user@example.com", "phone": "9876543210" }
```

Response:
```json
{ "exists": true, "byEmail": true, "byPhone": false }
```

If `exists` is true, do not call signup/OTP-create. Show: "Already registered, please sign in."

Rules:
- send email, phone, or both
- phone is normalized to digits only
- checks `auth.users`, `profiles`, `customers`
- DB also enforces unique lower(email) and normalized phone

## 2. Booking source tags (app + web)
When Android creates a booking:
```json
{
  "booking_source": "app",
  "first_login_source": "app",
  "sync_source": "android"
}
```
Website sends `booking_source: "website"` and `first_login_source: "website"`.

## 3. Booking FCM (confirmation + status)
After a booking is created or its status changes, call:

```http
POST https://ehwmwqqetgcbswzyhwod.supabase.co/functions/v1/booking-notify
apikey: <publishable anon key>
Content-Type: application/json

{ "bookingId": "<booking uuid>", "kind": "created" }
```
`kind` = `created` for confirmation, `status` for status changes.

The function resolves the customer from the booking, finds active FCM tokens and sends to web + Android. No Firebase secret is exposed.

## 4. Website Chrome / Windows alerts
Client dashboard has an **Enable browser alerts** button (bell-ring). It requests `Notification.permission`, registers `firebase-messaging-sw.js`, saves the FCM token, and shows desktop notifications for booking updates.
