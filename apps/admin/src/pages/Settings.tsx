import React, { useState, useEffect } from 'react'
import {
  RiCheckboxCircleFill,
  RiCloseLine,
  RiErrorWarningLine,
  RiEyeLine,
  RiEyeOffLine,
  RiImageLine,
  RiMessage2Line,
  RiPaletteLine,
  RiRefreshLine,
  RiSaveLine,
  RiSendPlaneLine,
  RiSettings6Line,
  RiSunLine,
} from '@remixicon/react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Spinner } from '@/components/base/spinner/spinner'
import { compressImage } from '../utils/imageCompressor'
import { getAdminProfile, loadAdminProfile, saveAdminProfile } from '../lib/adminProfile'
import { clearSettingsCache, setSettingsCache, getSettings } from '../lib/settingsCache'
import {
  THEME_PRESETS,
  AVAILABLE_HEADING_FONTS,
  AVAILABLE_BODY_FONTS,
  DEFAULT_TYPOGRAPHY,
  DEFAULT_CARD_STYLE,
  applyTheme,
  buildCustomConfig,
  ThemeConfig,
  TypographyConfig,
  CardStyleConfig,
  ThemeColors
} from '../utils/themeHelper'
import { Accordion, AccordionItem } from '@/components/base/accordion/accordion'
import { Avatar } from '@/components/base/avatar/avatar'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Checkbox } from '@/components/base/checkbox/checkbox'
import { ColorWell } from '@/components/base/color-picker/color-picker'
import { Divider } from '@/components/base/divider/divider'
import { FileUpload } from '@/components/base/file-upload/file-upload'
import { Input, InputBase, TextField } from '@/components/base/input/input'
import { Label } from '@/components/base/input/label'
import { Select, SelectItem } from '@/components/base/select/select'
import { Switch } from '@/components/base/switch/switch'
import { Textarea } from '@/components/base/textarea/textarea'
import { cx } from '@/utils/cx'

// â”€â”€ Custom palette helpers â”€â”€
const shadeHex = (hex: string, amount: number) => {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#2196F3'
  const num = parseInt(clean.slice(1), 16)
  const mix = (c: number) => Math.max(0, Math.min(255, Math.round(c + (amount < 0 ? 255 * amount : (255 - c) * amount))))
  const r = mix((num >> 16) & 255), g = mix((num >> 8) & 255), b = mix(num & 255)
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`
}

const textOn = (hex: string) => {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#FFFFFF'
  const n = parseInt(clean.slice(1), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? '#1A0C04' : '#FFF5EB'
}

const CustomColorField: React.FC<{ label: string; value: string; onChange: (v: string) => void; onRemove?: () => void }> = ({ label, value, onChange, onRemove }) => {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  const commit = () => {
    if (/^#[0-9a-fA-F]{6}$/.test(draft)) onChange(draft)
    else setDraft(value)
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-body-2-semibold text-text-primary">{label}</label>
        {onRemove && (
          <IconButton
            icon={RiCloseLine}
            size="small"
            aria-label="Remove this color"
            title="Remove this color"
            className="size-6 border-0 bg-transparent hover:bg-background-secondary-hover hover:text-text-error-primary"
            onClick={onRemove}
          />
        )}
      </div>
      <div className="flex items-center gap-2">
        <ColorWell
          value={value}
          onChange={(color) => onChange(color ? color.toString('hex') : value)}
          aria-label={label}
          wellClassName="size-10 rounded-xl"
        />
        <Input
          aria-label={`${label} hex value`}
          value={draft}
          onChange={setDraft}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }}
          placeholder="#RRGGBB"
          className="min-w-0 flex-1 font-mono"
        />
      </div>
    </div>
  )
}

export const Settings: React.FC = () => {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploadingLogo, setUploadingLogo] = useState(false)

  // Settings values
  const [businessName, setBusinessName] = useState('RWash')
  const [tagline, setTagline] = useState('The Art of Detailing at Your Doorstep')
  const [phoneNumber, setPhoneNumber] = useState('7852081659')
  const [whatsappSupportNumber, setWhatsappSupportNumber] = useState('917852081659')
  const [address, setAddress] = useState('Jhalana Doongri, near RIICO, Jaipur')
  const [logoUrl, setLogoUrl] = useState('')
  const [faviconUrl, setFaviconUrl] = useState('')
  const [adminName, setAdminName] = useState('Admin')
  const [adminAvatar, setAdminAvatar] = useState<string | null>(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [adminSaving, setAdminSaving] = useState(false)
  const [upiId, setUpiId] = useState('rwash@ybl')
  const [socialLinks, setSocialLinks] = useState<any>({})

  // OmniOTP Cloud Gateway values (POST request API)
  const [omniOtpEnabled, setOmniOtpEnabled] = useState(true)
  const [omniOtpApiUrl, setOmniOtpApiUrl] = useState('https://omniotp.onrender.com')
  const [omniOtpApiKey, setOmniOtpApiKey] = useState('')
  const [omniOtpAppName, setOmniOtpAppName] = useState('RWash')
  const [captchaSiteKey, setCaptchaSiteKey] = useState('')
  const [captchaSecretKey, setCaptchaSecretKey] = useState('')
  const [smsTemplate, setSmsTemplate] = useState('RWash: Your verification code is {otp}. Valid for 5 minutes. Do not share.')
  const [showApiKey, setShowApiKey] = useState(false)
  const [testSmsPhone, setTestSmsPhone] = useState('')
  const [sendingTestSms, setSendingTestSms] = useState(false)
  const [checkingHealth, setCheckingHealth] = useState(false)
  const [healthStatus, setHealthStatus] = useState<{ status: 'idle' | 'ok' | 'err'; message: string }>({ status: 'idle', message: '' })

  // Active theme preset
  const [themePreset, setThemePreset] = useState('SkyBlue')

  // Light Mode Colors (Every element)
  const [lightPrimary, setLightPrimary] = useState('#2196F3')
  const [lightBg, setLightBg] = useState('#E3F2FD')
  const [lightCard, setLightCard] = useState('#FFFFFF')
  const [lightBorder, setLightBorder] = useState('#E6CBB2')
  const [lightTextPrimary, setLightTextPrimary] = useState('#3D1E0B')
  const [lightTextSecondary, setLightTextSecondary] = useState('#542E16')
  const [lightAccent, setLightAccent] = useState('#A65D2E')
  const [lightBtn, setLightBtn] = useState('#2196F3')
  const [lightBtnText, setLightBtnText] = useState('#FFFFFF')
  const [lightHeaderBg, setLightHeaderBg] = useState('#FFFFFF')
  const [lightSidebarBg, setLightSidebarBg] = useState('#E3F2FD')

  // Dark Mode Colors (Every element)
  const [darkPrimary, setDarkPrimary] = useState('#E69D62')
  const [darkBg, setDarkBg] = useState('#120702')
  const [darkCard, setDarkCard] = useState('#210E04')
  const [darkBorder, setDarkBorder] = useState('#52270D')
  const [darkTextPrimary, setDarkTextPrimary] = useState('#FFF5EB')
  const [darkTextSecondary, setDarkTextSecondary] = useState('#E8C8AE')
  const [darkAccent, setDarkAccent] = useState('#E69D62')
  const [darkBtn, setDarkBtn] = useState('#A65D2E')
  const [darkBtnText, setDarkBtnText] = useState('#FFFFFF')
  const [darkHeaderBg, setDarkHeaderBg] = useState('#210E04')
  const [darkSidebarBg, setDarkSidebarBg] = useState('#120702')

  // Typography Settings
  const [headingFont, setHeadingFont] = useState(DEFAULT_TYPOGRAPHY.headingFont)
  const [bodyFont, setBodyFont] = useState(DEFAULT_TYPOGRAPHY.bodyFont)
  const [fontScale, setFontScale] = useState<'compact' | 'normal' | 'spacious'>('normal')
  const [headingWeight, setHeadingWeight] = useState<'700' | '800' | '900'>('800')
  const [letterSpacing, setLetterSpacing] = useState<'tight' | 'normal' | 'wide'>('tight')

  // Card Styling Settings
  const [cardRadius, setCardRadius] = useState<'sharp' | 'rounded' | 'extra-rounded' | 'ultra' | 'pill'>('extra-rounded')
  const [cardBorderWidth, setCardBorderWidth] = useState<'none' | 'thin' | 'normal' | 'thick'>('thin')
  const [cardShadow, setCardShadow] = useState<'none' | 'soft' | 'elevated' | 'glow'>('soft')
  const [cardGlassmorphism, setCardGlassmorphism] = useState(false)

  // Four manually added custom palette colors (saved to database)
  const [customColors, setCustomColors] = useState<string[] | null>(null)
  const [platform, setPlatform] = useState<'website' | 'app'>(() => (localStorage.getItem('rwash_admin_platform') as 'website' | 'app') || 'website')

  // Expandable sections & UI mode
  const [showAdvancedColors, setShowAdvancedColors] = useState(false)
  const [logoInputMode, setLogoInputMode] = useState<'upload' | 'url'>('upload')
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light')

  const { showToast } = useToast()

  const fetchSettings = async () => {
    setLoading(true)
    try {
      const profile = await loadAdminProfile()
      setAdminName(profile.display_name)
      setAdminAvatar(profile.avatar_url)

      const data = await getSettings(true)

      if (data) {
        setBusinessName(data.business_name || 'RWash')
        setPhoneNumber(data.phone_number || '7852081659')
        setWhatsappSupportNumber(data.whatsapp_support_number || '917852081659')
        setAddress(data.address || 'Jhalana Doongri, near RIICO, Jaipur')
        setLogoUrl(data.logo_url || '')
        setSocialLinks(data.social_links || {})
        setTagline(data.social_links?.tagline || 'The Art of Detailing at Your Doorstep')
        setFaviconUrl(data.social_links?.favicon_url || '')
        setUpiId(data.social_links?.upi_id || 'rwash@ybl')

        // Load OmniOTP configuration. API keys are stored outside public settings.
        const omni = data.social_links?.omni_otp
        if (omni) {
          setOmniOtpEnabled(omni.enabled !== false)
          setOmniOtpApiUrl(omni.api_url || 'https://omniotp.onrender.com')
          setOmniOtpAppName(omni.app_name || 'RWash')
          if (omni.message_template) setSmsTemplate(omni.message_template)
        }
        const { data: secureRows } = await supabase
          .from('secure_settings')
          .select('key, value')
          .in('key', ['omni_api_key', 'omni_api_url', 'omni_app_name', 'captcha_secret_key'])
        const secureMap = Object.fromEntries((secureRows || []).map((row: any) => [row.key, row.value || '']))
        setOmniOtpApiKey(secureMap.omni_api_key || '')
        setCaptchaSecretKey(secureMap.captcha_secret_key || '')
        setCaptchaSiteKey(data.social_links?.captcha?.site_key || '')

        // Load Theme Configuration for the active platform (website / app).
        // App falls back to website theme on first load so it is never blank.
        const isApp = platform === 'app'
        const tConfig: ThemeConfig = (data.social_links?.[isApp ? 'app_theme_config' : 'theme_config'] ||
          (isApp ? data.social_links?.theme_config : undefined))
        const tColor = data.social_links?.[isApp ? 'app_theme_color' : 'theme_color'] || 'SkyBlue'
        const savedCustom = data.social_links?.[isApp ? 'app_custom_colors' : 'custom_colors']
        if (Array.isArray(savedCustom) && savedCustom.length === 4 && savedCustom.every((c) => /^#[0-9a-fA-F]{6}$/.test(c))) {
          setCustomColors(savedCustom)
        } else if (tConfig?.light) {
          // No palette saved yet â€” seed the four boxes from the DB theme config
          // so the UI and the saved values always come from the database.
          setCustomColors([
            tConfig.light.primary || '#2196F3',
            tConfig.light.bg || '#E3F2FD',
            tConfig.light.card || '#FFFFFF',
            tConfig.light.accent || tConfig.light.primary || '#A65D2E',
          ])
        } else {
          setCustomColors(null)
        }

        if (tConfig && tConfig.light && tConfig.dark) {
          setThemePreset(tConfig.presetName || 'Custom')

          // Light
          setLightPrimary(tConfig.light.primary || '#2196F3')
          setLightBg(tConfig.light.bg || '#E3F2FD')
          setLightCard(tConfig.light.card || '#FFFFFF')
          setLightBorder(tConfig.light.border || '#E6CBB2')
          setLightTextPrimary(tConfig.light.textPrimary || '#3D1E0B')
          setLightTextSecondary(tConfig.light.textSecondary || '#542E16')
          setLightAccent(tConfig.light.accent || tConfig.light.primary || '#2196F3')
          setLightBtn(tConfig.light.btn || tConfig.light.primary || '#2196F3')
          setLightBtnText(tConfig.light.btnText || textOn(tConfig.light.btn || tConfig.light.primary || '#2196F3'))
          setLightHeaderBg(tConfig.light.headerBg || tConfig.light.card || '#FFFFFF')
          setLightSidebarBg(tConfig.light.sidebarBg || tConfig.light.bg || '#E3F2FD')

          // Dark
          setDarkPrimary(tConfig.dark.primary || '#E69D62')
          setDarkBg(tConfig.dark.bg || '#120702')
          setDarkCard(tConfig.dark.card || '#210E04')
          setDarkBorder(tConfig.dark.border || '#52270D')
          setDarkTextPrimary(tConfig.dark.textPrimary || '#FFF5EB')
          setDarkTextSecondary(tConfig.dark.textSecondary || '#E8C8AE')
          setDarkAccent(tConfig.dark.accent || tConfig.dark.primary || '#E69D62')
          setDarkBtn(tConfig.dark.btn || tConfig.dark.primary || '#A65D2E')
          setDarkBtnText(tConfig.dark.btnText || textOn(tConfig.dark.btn || tConfig.dark.primary || '#A65D2E'))
          setDarkHeaderBg(tConfig.dark.headerBg || tConfig.dark.card || '#210E04')
          setDarkSidebarBg(tConfig.dark.sidebarBg || tConfig.dark.bg || '#120702')

          // Typography
          if (tConfig.typography) {
            setHeadingFont(tConfig.typography.headingFont || DEFAULT_TYPOGRAPHY.headingFont)
            setBodyFont(tConfig.typography.bodyFont || DEFAULT_TYPOGRAPHY.bodyFont)
            setFontScale(tConfig.typography.fontScale || 'normal')
            setHeadingWeight(tConfig.typography.headingWeight || '800')
            setLetterSpacing(tConfig.typography.letterSpacing || 'tight')
          }

          // Card Style
          if (tConfig.cardStyle) {
            setCardRadius(tConfig.cardStyle.radius || 'extra-rounded')
            setCardBorderWidth(tConfig.cardStyle.borderWidth || 'thin')
            setCardShadow(tConfig.cardStyle.shadow || 'soft')
            setCardGlassmorphism(!!tConfig.cardStyle.glassmorphism)
          }

          applyTheme(tConfig, false)
        } else if (THEME_PRESETS[tColor]) {
          const p = THEME_PRESETS[tColor]
          setThemePreset(tColor)
          loadPresetIntoState(p)
          applyTheme(p, false)
        }
      }
    } catch (err: any) {
      showToast('Failed to fetch settings: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  // Reload the correct platform's settings whenever the header switch changes.
  useEffect(() => {
    const onPlatformChange = (e: Event) => {
      const next = (e as CustomEvent).detail
      if (next === 'website' || next === 'app') setPlatform(next)
    }
    window.addEventListener('rwash:platform-change', onPlatformChange)
    return () => window.removeEventListener('rwash:platform-change', onPlatformChange)
  }, [])

  useEffect(() => {
    fetchSettings()
  }, [platform])

  // Helper to load preset values into state
  const loadPresetIntoState = (p: ThemeConfig) => {
    setLightPrimary(p.light.primary)
    setLightBg(p.light.bg)
    setLightCard(p.light.card)
    setLightBorder(p.light.border)
    setLightTextPrimary(p.light.textPrimary)
    setLightTextSecondary(p.light.textSecondary)
    setLightAccent(p.light.accent)
    setLightBtn(p.light.btn)
    setLightBtnText(p.light.btnText || textOn(p.light.btn))
    setLightHeaderBg(p.light.headerBg || p.light.card)
    setLightSidebarBg(p.light.sidebarBg || p.light.bg)

    setDarkPrimary(p.dark.primary)
    setDarkBg(p.dark.bg)
    setDarkCard(p.dark.card)
    setDarkBorder(p.dark.border)
    setDarkTextPrimary(p.dark.textPrimary)
    setDarkTextSecondary(p.dark.textSecondary)
    setDarkAccent(p.dark.accent)
    setDarkBtn(p.dark.btn)
    setDarkBtnText(p.dark.btnText || textOn(p.dark.btn))
    setDarkHeaderBg(p.dark.headerBg || p.dark.card)
    setDarkSidebarBg(p.dark.sidebarBg || p.dark.bg)

    if (p.typography) {
      setHeadingFont(p.typography.headingFont)
      setBodyFont(p.typography.bodyFont)
      setFontScale(p.typography.fontScale)
      setHeadingWeight(p.typography.headingWeight)
      setLetterSpacing(p.typography.letterSpacing)
    }

    if (p.cardStyle) {
      setCardRadius(p.cardStyle.radius)
      setCardBorderWidth(p.cardStyle.borderWidth)
      setCardShadow(p.cardStyle.shadow)
      setCardGlassmorphism(p.cardStyle.glassmorphism)
    }
  }

  // Preset Selection Handler
  const handleSelectPreset = (key: string) => {
    const preset = THEME_PRESETS[key]
    if (!preset) return
    setThemePreset(key)
    loadPresetIntoState(preset)
    applyTheme(preset, false)
    showToast(`Applied ${preset.presetName} preview! Click Save to apply everywhere.`, 'info')
  }

  // Build current active ThemeConfig from state
  const buildConfig = (custom: string[] | null = customColors): ThemeConfig => {
    const typography: TypographyConfig = {
      headingFont,
      bodyFont,
      fontScale,
      headingWeight,
      letterSpacing,
    }

    const cardStyle: CardStyleConfig = {
      radius: cardRadius,
      borderWidth: cardBorderWidth,
      shadow: cardShadow,
      glassmorphism: cardGlassmorphism,
    }

    let light: ThemeColors = {
      primary: lightPrimary,
      bg: lightBg,
      card: lightCard,
      border: lightBorder,
      textPrimary: lightTextPrimary,
      textSecondary: lightTextSecondary,
      accent: lightAccent,
      btn: lightBtn,
      btnText: lightBtnText,
      headerBg: lightHeaderBg,
      sidebarBg: lightSidebarBg,
    }

    let dark: ThemeColors = {
      primary: darkPrimary,
      bg: darkBg,
      card: darkCard,
      border: darkBorder,
      textPrimary: darkTextPrimary,
      textSecondary: darkTextSecondary,
      accent: darkAccent,
      btn: darkBtn,
      btnText: darkBtnText,
      headerBg: darkHeaderBg,
      sidebarBg: darkSidebarBg,
    }

    // DB-stored palette colors override the preset. First four drive the theme.
    if (custom && custom.length > 0) {
      const [brand = light.primary, bg = light.bg, card = light.card, accent = light.accent] = custom
      const dBg = shadeHex(bg, -0.82)
      const dCard = shadeHex(card, -0.88)
      light = {
        ...light,
        primary: brand,
        btn: brand,
        btnText: lightBtnText || textOn(brand),
        accent,
        bg,
        card,
        border: shadeHex(card, -0.12),
        textPrimary: textOn(bg),
        textSecondary: textOn(bg),
        headerBg: card,
        sidebarBg: bg,
      }
      dark = {
        ...dark,
        primary: shadeHex(brand, 0.35),
        btn: shadeHex(brand, 0.18),
        btnText: darkBtnText || textOn(shadeHex(brand, 0.18)),
        accent: shadeHex(accent, 0.35),
        bg: dBg,
        card: dCard,
        border: shadeHex(card, -0.72),
        textPrimary: textOn(dBg),
        textSecondary: textOn(dCard),
        headerBg: dCard,
        sidebarBg: dBg,
      }
    }

    return {
      presetName: themePreset,
      light,
      dark,
      typography,
      cardStyle,
    }
  }

  const getCurrentConfig = (): ThemeConfig => buildConfig()

  // Trigger live preview when any appearance control changes
  const applyLivePreview = (overrides?: Partial<ThemeConfig>) => {
    const base = getCurrentConfig()
    const merged = { ...base, ...overrides }
    applyTheme(merged, false)
  }

  // Check OmniOTP Gateway Health without dispatching a real OTP
  const handleCheckHealth = async () => {
    if (!omniOtpApiUrl.trim()) {
      setHealthStatus({ status: 'err', message: 'OmniOTP API URL is empty. Please enter your service URL.' })
      return
    }
    setCheckingHealth(true)
    const base = omniOtpApiUrl.trim().replace(/\/+$/, '')
    let lastError = 'Could not reach OmniOTP server.'

    try {
      for (const path of ['/api/v1/health', '/health']) {
        const res = await fetch(base + path, {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'x-api-key': omniOtpApiKey.trim(),
          },
        })
        if (res.ok) {
          setHealthStatus({
            status: 'ok',
            message: 'OmniOTP Server is reachable and healthy.',
          })
          return
        }
        lastError = `OmniOTP server responded with status ${res.status}`
      }
      setHealthStatus({ status: 'err', message: lastError })
    } catch (err: any) {
      setHealthStatus({
        status: 'err',
        message: `Connection failed: ${err?.message || lastError}`,
      })
    } finally {
      setCheckingHealth(false)
    }
  }

  // Test SMS Dispatcher via OmniOTP POST API
  const handleSendTestSms = async () => {
    if (!testSmsPhone.trim()) {
      showToast('Please enter a recipient mobile number for the test SMS.', 'warning')
      return
    }
    let to = testSmsPhone.trim().replace(/[\s-]/g, '')
    if (/^\d{10}$/.test(to)) to = '+91' + to

    setSendingTestSms(true)
    try {
      const url = omniOtpApiUrl.trim().replace(/\/+$/, '') + '/api/v1/otp/send'
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'x-api-key': omniOtpApiKey.trim(),
        },
        body: JSON.stringify({
          phone: to,
          app_name: omniOtpAppName.trim() || 'RWash',
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || data?.error || `OmniOTP status ${res.status}`)
      }

      showToast(`Test OTP dispatched successfully to ${to} via OmniOTP! (Session: ${data.session_id})`, 'success')
    } catch (err: any) {
      showToast('Test SMS failed: ' + err.message, 'error')
    } finally {
      setSendingTestSms(false)
    }
  }

  // Handle Logo Upload
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
    if (!allowedTypes.includes(file.type)) {
      showToast('Unsupported format! Please upload JPG, PNG, WEBP or SVG.', 'warning')
      return
    }

    setUploadingLogo(true)
    try {
      const compressed = await compressImage(file, 400, 400, 0.85)
      let uploadedUrl = ''

      try {
        const fileExt = file.name.split('.').pop() || 'png'
        const fileName = `brand_logo_${Date.now()}.${fileExt}`
        const filePath = `logos/${fileName}`

        const { error: uploadError } = await supabase.storage
          .from('rwash-images')
          .upload(filePath, compressed, { cacheControl: '3600', upsert: false })

        if (!uploadError) {
          const { data } = supabase.storage.from('rwash-images').getPublicUrl(filePath)
          if (data?.publicUrl) {
            uploadedUrl = data.publicUrl
          }
        }
      } catch (storageErr) {
        console.warn('Storage fallback to data URL', storageErr)
      }

      if (!uploadedUrl) {
        uploadedUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(reader.result as string)
          reader.readAsDataURL(compressed)
        })
      }

      setLogoUrl(uploadedUrl)
      if (!faviconUrl) {
        setFaviconUrl(uploadedUrl)
      }
      showToast('Brand Logo loaded! Click "Save All Settings" to publish.', 'success')
    } catch (err: any) {
      showToast('Logo upload failed: ' + err.message, 'error')
    } finally {
      setUploadingLogo(false)
    }
  }

  // Save Settings to Supabase DB
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!businessName.trim()) {
      showToast('Business Name is required', 'warning')
      return
    }

    setSaving(true)
    try {
      const finalConfig = getCurrentConfig()
      const isApp = platform === 'app'

      // Website and Android App keep separate theme configs in the same DB row.
      // Saving app settings never overwrites the live website theme (and vice versa).
      const updatedSocialLinks = {
        ...socialLinks,
        active_platform: platform,
        tagline: tagline.trim(),
        favicon_url: faviconUrl.trim() || logoUrl.trim(),
        ...(isApp ? {} : {
          theme_color: themePreset,
          theme_config: finalConfig,
          custom_colors: customColors,
        }),
        app_theme_color: isApp ? themePreset : socialLinks?.app_theme_color,
        app_theme_config: isApp ? finalConfig : socialLinks?.app_theme_config,
        app_custom_colors: isApp ? customColors : socialLinks?.app_custom_colors,
        upi_id: upiId.trim(),
        captcha: {
          enabled: Boolean(captchaSiteKey.trim() && captchaSecretKey.trim()),
          site_key: captchaSiteKey.trim(),
        },
        omni_otp: {
          enabled: omniOtpEnabled,
          api_url: omniOtpApiUrl.trim(),
          app_name: omniOtpAppName.trim(),
          message_template: smsTemplate.trim(),
        },
      }

      const { error } = await supabase
        .from('settings')
        .upsert({
          id: 1,
          business_name: businessName.trim(),
          phone_number: phoneNumber || null,
          whatsapp_support_number: whatsappSupportNumber || null,
          address: address || null,
          logo_url: logoUrl.trim() || null,
          social_links: updatedSocialLinks,
          updated_at: new Date().toISOString(),
        })

      if (error) throw error

      const { error: secureError } = await supabase.from('secure_settings').upsert([
        { key: 'omni_api_key', value: omniOtpApiKey.trim(), updated_at: new Date().toISOString() },
        { key: 'omni_api_url', value: omniOtpApiUrl.trim(), updated_at: new Date().toISOString() },
        { key: 'omni_app_name', value: omniOtpAppName.trim(), updated_at: new Date().toISOString() },
        { key: 'captcha_secret_key', value: captchaSecretKey.trim(), updated_at: new Date().toISOString() },
      ])
      if (secureError) throw secureError

      clearSettingsCache()
      setSettingsCache({
        ...((await getSettings(true)) || { id: 1 }),
        business_name: businessName.trim(),
        logo_url: logoUrl.trim() || null,
        social_links: updatedSocialLinks,
      } as any)
      window.dispatchEvent(new Event('rwash:settings-updated'))

      // Apply locally and update page title/favicon
      applyTheme(finalConfig)
      document.title = `${businessName.trim()} â€“ Admin Control Panel`
      if (logoUrl) {
        let fav = document.querySelector("link[rel*='icon']") as HTMLLinkElement
        if (!fav) {
          fav = document.createElement('link')
          fav.rel = 'icon'
          document.head.appendChild(fav)
        }
        fav.href = faviconUrl.trim() || logoUrl.trim()
      }

      showToast(`${isApp ? 'Android App' : 'Website'} theme, typography, card styles & SMS config saved. The other platform is unchanged.`, 'success')
    } catch (err: any) {
      showToast('Failed to save settings: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleAvatarUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image', 'warning')
      return
    }
    setUploadingAvatar(true)
    try {
      const compressed = await compressImage(file, { maxWidth: 320, maxHeight: 320, maxSizeMB: 0.3 })
      const ext = compressed.name.split('.').pop() || 'webp'
      const path = `avatars/admin_${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('rwash-images').upload(path, compressed, { contentType: compressed.type, upsert: true })
      if (error) throw error
      const { data } = supabase.storage.from('rwash-images').getPublicUrl(path)
      setAdminAvatar(data.publicUrl)
      showToast('Profile image uploaded â€” click Save Admin Profile', 'success')
    } catch (err: any) {
      showToast(err.message ?? 'Upload failed', 'error')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleAdminSave = async () => {
    setAdminSaving(true)
    try {
      await saveAdminProfile({ display_name: adminName.trim() || 'Admin', avatar_url: adminAvatar })
      showToast('Admin profile saved', 'success')
    } catch (err: any) {
      showToast(err.message ?? 'Could not save admin profile', 'error')
    } finally {
      setAdminSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Spinner size="lg" aria-label="Loading settings" />
        <p className="text-body-2-medium text-text-secondary">Loading Brand &amp; System Settings...</p>
      </div>
    )
  }

  const cardClass = 'rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs'
  const paddedCardClass = cx(cardClass, 'sm:p-8')
  const sectionTitleClass = 'flex items-center gap-2 text-title-3-semibold text-text-primary'
  const labelClass = 'text-body-2-semibold text-text-secondary'
  const fieldClass = 'w-full'

  return (
    <div className="animate-fade-in mx-auto max-w-6xl space-y-8 pb-20 font-sans">

      {/* Page Header */}
      <div className="flex flex-col gap-4 border-b border-separator-border pb-5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className={cx(sectionTitleClass, 'text-title-1-semibold')}>
            <RiPaletteLine className="size-6 text-foreground-icon-secondary" aria-hidden />
            Brand, Theme, Typography &amp; SMS Control Center
          </h1>
          <p className="text-body-2-medium text-text-secondary">
            Editing <strong className="uppercase">{platform === 'app' ? 'Android App' : 'Website'}</strong> appearance. Use the switch in the top bar to edit the other platform â€” its settings stay untouched.
          </p>
        </div>

        <Button
          variant="primary"
          className="self-start md:self-auto"
          leadingIcon={RiSaveLine}
          onClick={handleFormSubmit}
          disabled={saving || uploadingLogo}
        >
          {saving ? 'Saving...' : 'Save All Settings'}
        </Button>
      </div>

      <form onSubmit={handleFormSubmit} className="space-y-8">

        {/* Admin profile â€” stored in its own DB table and shared by header/sidebar */}
        <div className={cardClass}>
          <div className="mb-4 flex items-center gap-2">
            <h3 className="text-caption-1-semibold uppercase tracking-wider text-text-primary">Admin Profile</h3>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <label className="relative size-16 shrink-0 cursor-pointer overflow-hidden rounded-2xl border-2 border-border-button-default bg-background-tertiary-default">
              <Avatar
                size="lg"
                className="size-full rounded-2xl"
                src={adminAvatar || undefined}
                initials={(adminName || 'A').slice(0, 1).toUpperCase()}
              />
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => { const file = e.target.files?.[0]; if (file) handleAvatarUpload(file); e.target.value = '' }}
              />
              {uploadingAvatar && (
                <span className="absolute inset-0 flex items-center justify-center bg-black/40 text-body-2-semibold text-text-white">
                  Uploading
                </span>
              )}
            </label>
            <div className="flex w-full flex-1 flex-col gap-2">
              <Input
                aria-label="Admin name"
                className={fieldClass}
                value={adminName}
                onChange={setAdminName}
                placeholder="Admin name"
              />
              <Button
                variant="primary"
                size="small"
                type="button"
                className="self-start"
                onClick={handleAdminSave}
                disabled={adminSaving}
              >
                {adminSaving ? 'Savingâ€¦' : 'Save Admin Profile'}
              </Button>
            </div>
          </div>
        </div>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            COLOR PALETTE â€” four manual hex codes with live preview
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <div className={cx(paddedCardClass, 'space-y-6')}>

          {/* Four palette codes with a live visual preview â€” saved to the active platform in DB */}
          <div className="space-y-5 rounded-2xl border border-border-button-default bg-background-secondary-default p-5">
            <div className="border-b border-separator-border pb-3">
              <h3 className={cx(sectionTitleClass, 'text-body-medium')}>
                <RiPaletteLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                Palette Codes â€” {platform === 'app' ? 'Android App' : 'Website'}
              </h3>
              <p className="mt-1 text-body-2-medium text-text-secondary">
                Type any 6-digit hex code. The preview updates instantly and the values are saved in the database for this platform only.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Brand / Buttons', fallback: lightPrimary },
                { label: 'Page Background', fallback: lightBg },
                { label: 'Card Surface', fallback: lightCard },
                { label: 'Accent', fallback: lightAccent },
              ].map((slot, idx) => (
                <CustomColorField
                  key={slot.label}
                  label={`${idx + 1}. ${slot.label}`}
                  value={customColors?.[idx] || slot.fallback}
                  onChange={(v) => {
                    const base = customColors || [lightPrimary, lightBg, lightCard, lightAccent]
                    const next = [...base]
                    next[idx] = v
                    setThemePreset('Custom')
                    setCustomColors(next)
                    applyTheme(buildConfig(next), false)
                  }}
                />
              ))}
            </div>

            {/* Live preview â€” shows exactly how the four codes work together */}
            {(() => {
              const [brand = lightPrimary, bg = lightBg, card = lightCard, accent = lightAccent] = customColors || []
              return (
                <div className="overflow-hidden rounded-2xl border border-border-button-default" style={{ backgroundColor: bg }}>
                  <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ borderBottom: `1px solid ${accent}55` }}>
                    <span className="text-body-2-semibold uppercase tracking-wider" style={{ color: textOn(bg) }}>Live Preview</span>
                    <span className="rounded-full px-2 py-0.5 text-body-2-semibold" style={{ backgroundColor: accent, color: textOn(accent) }}>Accent</span>
                  </div>
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <div className="flex-1 rounded-xl p-4 shadow-xs" style={{ backgroundColor: card, color: textOn(card), border: `1px solid ${accent}44` }}>
                      <p className="text-body-medium font-bold">Card Surface</p>
                      <p className="mt-1 text-body-2-regular opacity-80">Text stays readable on your chosen background.</p>
                    </div>
                    <Button
                      variant="primary"
                      className="uppercase tracking-wide"
                      leadingIcon={RiPaletteLine}
                      style={{ backgroundColor: brand, color: textOn(brand) }}
                    >
                      Primary Button
                    </Button>
                  </div>
                </div>
              )
            })()}
          </div>

          {/* Primary & Background Color Pickers (Core) */}
          <div className="grid grid-cols-1 gap-6 pt-2 md:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-border-button-default bg-background-secondary-default p-5">
              <div className="flex items-center justify-between gap-2 border-b border-separator-border pb-2">
                <span className={cx(sectionTitleClass, 'text-body-medium')}>
                  <RiSunLine className="size-4 text-foreground-icon-secondary" aria-hidden />
                  Light Mode (Day Theme)
                </span>
                <span className="text-body-2-semibold text-text-tertiary">Base Canvas</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <span className={labelClass}>Primary Brand Color</span>
                  <div className="flex items-center gap-2">
                    <ColorWell
                      value={lightPrimary}
                      aria-label="Primary Brand Color"
                      wellClassName="size-9 rounded-xl"
                      onChange={(color) => {
                        const hex = color ? color.toString('hex') : lightPrimary
                        setThemePreset('Custom')
                        setLightPrimary(hex)
                        setLightBtn(hex)
                        applyLivePreview({ light: { ...getCurrentConfig().light, primary: hex, btn: hex } })
                      }}
                    />
                    <Input
                      aria-label="Primary Brand Color hex"
                      value={lightPrimary}
                      onChange={(value) => {
                        setThemePreset('Custom')
                        setLightPrimary(value)
                        setLightBtn(value)
                        applyLivePreview({ light: { ...getCurrentConfig().light, primary: value, btn: value } })
                      }}
                      className="min-w-0 flex-1 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <span className={labelClass}>Button Text Color</span>
                  <div className="flex items-center gap-2">
                    <ColorWell
                      value={lightBtnText}
                      aria-label="Button Text Color"
                      wellClassName="size-9 rounded-xl"
                      onChange={(color) => {
                        const hex = color ? color.toString('hex') : lightBtnText
                        setLightBtnText(hex)
                        applyLivePreview({ light: { ...getCurrentConfig().light, btnText: hex } })
                      }}
                    />
                    <span className="font-mono text-body-2-semibold text-text-secondary">{lightBtnText}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className={labelClass}>Page Background</span>
                  <div className="flex items-center gap-2">
                    <ColorWell
                      value={lightBg}
                      aria-label="Page Background"
                      wellClassName="size-9 rounded-xl"
                      onChange={(color) => {
                        const hex = color ? color.toString('hex') : lightBg
                        setThemePreset('Custom')
                        setLightBg(hex)
                        applyLivePreview({ light: { ...getCurrentConfig().light, bg: hex } })
                      }}
                    />
                    <Input
                      aria-label="Page Background hex"
                      value={lightBg}
                      onChange={(value) => {
                        setThemePreset('Custom')
                        setLightBg(value)
                        applyLivePreview({ light: { ...getCurrentConfig().light, bg: value } })
                      }}
                      className="min-w-0 flex-1 font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Toggle for Advanced Element Colors */}
          <Accordion
            variant="contained"
            expandedKeys={showAdvancedColors ? new Set(['advanced']) : new Set()}
            onExpandedChange={(keys) => setShowAdvancedColors(keys.has('advanced'))}
          >
            <AccordionItem
              id="advanced"
              title={showAdvancedColors ? 'Hide Advanced Element Colors' : 'Customize Individual Elements (Cards, Borders, Text, Header, Sidebar)'}
              description="Fine-grained control over every surface of the active platform."
            >
              <div className="grid grid-cols-1 gap-6">
                <div className="space-y-3">
                  <span className="flex items-center gap-1 text-body-2-semibold text-text-secondary">
                    <RiSunLine className="size-3.5" aria-hidden /> Page Elements
                  </span>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      { label: 'Card / Surface', value: lightCard, set: setLightCard, key: 'card' as const },
                      { label: 'Border Color', value: lightBorder, set: setLightBorder, key: 'border' as const },
                      { label: 'Heading Text', value: lightTextPrimary, set: setLightTextPrimary, key: 'textPrimary' as const },
                      { label: 'Body Text', value: lightTextSecondary, set: setLightTextSecondary, key: 'textSecondary' as const },
                      { label: 'Header Background', value: lightHeaderBg, set: setLightHeaderBg, key: 'headerBg' as const },
                      { label: 'Sidebar Background', value: lightSidebarBg, set: setLightSidebarBg, key: 'sidebarBg' as const },
                    ].map((item) => (
                      <div key={item.label} className="space-y-1">
                        <span className={labelClass}>{item.label}</span>
                        <ColorWell
                          value={item.value}
                          aria-label={item.label}
                          onChange={(color) => {
                            const hex = color ? color.toString('hex') : item.value
                            item.set(hex)
                            applyLivePreview({ light: { ...getCurrentConfig().light, [item.key]: hex } })
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </AccordionItem>
          </Accordion>
        </div>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            2. DYNAMIC TYPOGRAPHY (FONTS, SCALE, LETTER SPACING)
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <div className={cx(paddedCardClass, 'space-y-6')}>
          <div className="border-b border-separator-border pb-4">
            <h2 className={sectionTitleClass}>
              <RiSettings6Line className="size-5 text-foreground-icon-secondary" aria-hidden />
              Typography &amp; Font Family (Dynamic Google Fonts)
            </h2>
            <p className="mt-1 text-body-2-medium text-text-secondary">
              Choose fonts for headings and body content. Automatically loads web fonts and applies across both Client and Admin interfaces.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <span className={labelClass}>Heading Font Family</span>
              <Select
                aria-label="Heading Font Family"
                className={fieldClass}
                selectedKey={headingFont}
                onSelectionChange={(key) => {
                  const value = String(key)
                  setHeadingFont(value)
                  applyLivePreview({ typography: { ...getCurrentConfig().typography!, headingFont: value } })
                }}
              >
                {AVAILABLE_HEADING_FONTS.map((font) => (
                  <SelectItem key={font} id={font}>{font}</SelectItem>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <span className={labelClass}>Body Font Family</span>
              <Select
                aria-label="Body Font Family"
                className={fieldClass}
                selectedKey={bodyFont}
                onSelectionChange={(key) => {
                  const value = String(key)
                  setBodyFont(value)
                  applyLivePreview({ typography: { ...getCurrentConfig().typography!, bodyFont: value } })
                }}
              >
                {AVAILABLE_BODY_FONTS.map((font) => (
                  <SelectItem key={font} id={font}>{font}</SelectItem>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <span className={labelClass}>Text Scaling</span>
              <Select
                aria-label="Text Scaling"
                className={fieldClass}
                selectedKey={fontScale}
                onSelectionChange={(key) => {
                  const val = key as any
                  setFontScale(val)
                  applyLivePreview({ typography: { ...getCurrentConfig().typography!, fontScale: val } })
                }}
              >
                <SelectItem id="compact">Compact (92%)</SelectItem>
                <SelectItem id="normal">Standard (100%)</SelectItem>
                <SelectItem id="spacious">Spacious (108%)</SelectItem>
              </Select>
            </div>

            <div className="space-y-1">
              <span className={labelClass}>Heading Weight &amp; Tracking</span>
              <div className="flex gap-2">
                <Select
                  aria-label="Heading Weight"
                  selectedKey={headingWeight}
                  onSelectionChange={(key) => {
                    const val = key as any
                    setHeadingWeight(val)
                    applyLivePreview({ typography: { ...getCurrentConfig().typography!, headingWeight: val } })
                  }}
                >
                  <SelectItem id="700">Bold 700</SelectItem>
                  <SelectItem id="800">ExtraBold 800</SelectItem>
                  <SelectItem id="900">Black 900</SelectItem>
                </Select>
                <Select
                  aria-label="Letter Spacing"
                  selectedKey={letterSpacing}
                  onSelectionChange={(key) => {
                    const val = key as any
                    setLetterSpacing(val)
                    applyLivePreview({ typography: { ...getCurrentConfig().typography!, letterSpacing: val } })
                  }}
                >
                  <SelectItem id="tight">Tight</SelectItem>
                  <SelectItem id="normal">Normal</SelectItem>
                  <SelectItem id="wide">Wide</SelectItem>
                </Select>
              </div>
            </div>
          </div>

          {/* Live Typography Preview Box */}
          <div
            className="space-y-2 rounded-2xl border p-5 transition-colors"
            style={{ backgroundColor: lightBg, borderColor: lightBorder }}
          >
            <span className="text-body-2-semibold uppercase tracking-widest text-text-tertiary">Live Typography Preview</span>
            <h4
              className="text-title-2-bold"
              style={{ fontFamily: `"${headingFont}", sans-serif`, color: lightTextPrimary }}
            >
              The Art of Premium Doorstep Detailing
            </h4>
            <p
              className="text-body-2-regular leading-relaxed"
              style={{ fontFamily: `"${bodyFont}", sans-serif`, color: lightTextSecondary }}
            >
              RWash delivers showroom finish right at your home or office parking with eco-friendly steam gloss wash and certified ceramic coat protection.
            </p>
          </div>
        </div>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            3. DYNAMIC CARD STYLING (CORNER RADIUS, BORDER, SHADOW, GLASSMORPHISM)
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <div className={cx(paddedCardClass, 'space-y-6')}>
          <div className="border-b border-separator-border pb-4">
            <h2 className={sectionTitleClass}>
              <RiSettings6Line className="size-5 text-foreground-icon-secondary" aria-hidden />
              Card &amp; Container Styling (Dynamic Curves, Borders &amp; Shadows)
            </h2>
            <p className="mt-1 text-body-2-medium text-text-secondary">
              Customize the shape, border thickness, ambient shadows, and glassmorphism of all cards and widgets in the application.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <span className={labelClass}>Card Corner Radius</span>
              <Select
                aria-label="Card Corner Radius"
                className={fieldClass}
                selectedKey={cardRadius}
                onSelectionChange={(key) => {
                  const val = key as any
                  setCardRadius(val)
                  applyLivePreview({ cardStyle: { ...getCurrentConfig().cardStyle!, radius: val } })
                }}
              >
                <SelectItem id="sharp">Sharp (6px)</SelectItem>
                <SelectItem id="rounded">Rounded (12px)</SelectItem>
                <SelectItem id="extra-rounded">Modern (22px)</SelectItem>
                <SelectItem id="ultra">Ultra Curved (32px)</SelectItem>
                <SelectItem id="pill">Pill (Full Round)</SelectItem>
              </Select>
            </div>

            <div className="space-y-1">
              <span className={labelClass}>Card Border Width</span>
              <Select
                aria-label="Card Border Width"
                className={fieldClass}
                selectedKey={cardBorderWidth}
                onSelectionChange={(key) => {
                  const val = key as any
                  setCardBorderWidth(val)
                  applyLivePreview({ cardStyle: { ...getCurrentConfig().cardStyle!, borderWidth: val } })
                }}
              >
                <SelectItem id="none">None (0px)</SelectItem>
                <SelectItem id="thin">Thin (1px)</SelectItem>
                <SelectItem id="normal">Standard (2px)</SelectItem>
                <SelectItem id="thick">Bold (3px)</SelectItem>
              </Select>
            </div>

            <div className="space-y-1">
              <span className={labelClass}>Card Shadow Depth</span>
              <Select
                aria-label="Card Shadow Depth"
                className={fieldClass}
                selectedKey={cardShadow}
                onSelectionChange={(key) => {
                  const val = key as any
                  setCardShadow(val)
                  applyLivePreview({ cardStyle: { ...getCurrentConfig().cardStyle!, shadow: val } })
                }}
              >
                <SelectItem id="none">Flat / No Shadow</SelectItem>
                <SelectItem id="soft">Clean &amp; Soft</SelectItem>
                <SelectItem id="elevated">Luxury Elevated</SelectItem>
                <SelectItem id="glow">Ambient Brand Glow</SelectItem>
              </Select>
            </div>

            <div className="space-y-1">
              <span className={labelClass}>Glassmorphism Effect</span>
              <div className="flex items-center rounded-xl border border-border-button-default bg-background-secondary-default px-3 py-2.5">
                <Checkbox
                  isSelected={cardGlassmorphism}
                  onChange={(checked) => {
                    setCardGlassmorphism(checked)
                    applyLivePreview({ cardStyle: { ...getCurrentConfig().cardStyle!, glassmorphism: checked } })
                  }}
                >
                  <span className="text-body-medium text-text-primary">Frosted Glass Blur</span>
                </Checkbox>
              </div>
            </div>
          </div>

          {/* Live Card Sample Widget */}
          <div
            className="flex flex-col gap-4 border p-6 transition-all sm:flex-row sm:items-center sm:justify-between"
            style={{
              backgroundColor: lightCard,
              borderColor: lightBorder,
              borderRadius: cardRadius === 'sharp' ? '6px' : cardRadius === 'rounded' ? '12px' : cardRadius === 'extra-rounded' ? '22px' : cardRadius === 'ultra' ? '32px' : '9999px',
              borderWidth: cardBorderWidth === 'none' ? '0px' : cardBorderWidth === 'thin' ? '1px' : cardBorderWidth === 'normal' ? '2px' : '3px',
              boxShadow: cardShadow === 'none' ? 'none' : cardShadow === 'soft' ? '0 4px 16px -2px rgba(0,0,0,0.06)' : cardShadow === 'elevated' ? '0 14px 34px -4px rgba(0,0,0,0.14)' : `0 8px 30px ${lightPrimary}33`,
            }}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex size-12 items-center justify-center rounded-2xl font-bold shadow-xs"
                style={{ backgroundColor: lightPrimary, color: textOn(lightPrimary) }}
              >
                RW
              </div>
              <div>
                <h5 className="text-body-medium" style={{ color: lightTextPrimary }}>Dynamic Preview Card</h5>
                <p className="text-body-2-regular" style={{ color: lightTextSecondary }}>Card styling adjusts across all app widgets</p>
              </div>
            </div>
            <Button
              variant="primary"
              className="uppercase tracking-wider"
              style={{ backgroundColor: lightPrimary, color: textOn(lightPrimary) }}
            >
              Action Button
            </Button>
          </div>
        </div>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            4. OMNI-OTP CLOUD GATEWAY SETTINGS (POST API)
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <div className={cx(paddedCardClass, 'space-y-6')}>
          <div className="flex flex-col gap-3 border-b border-separator-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              <h2 className={sectionTitleClass}>
                <RiMessage2Line className="size-5 text-foreground-icon-secondary" aria-hidden />
                OmniOTP Cloud Gateway (POST Request API)
              </h2>
              <p className="text-body-2-medium text-text-secondary">
                Dispatches real OTPs via POST requests to your OmniOTP service with instant session verification.
              </p>
            </div>
            <Switch
              isSelected={omniOtpEnabled}
              onChange={setOmniOtpEnabled}
              aria-label="OmniOTP status"
            >
              {omniOtpEnabled ? 'OmniOTP Active' : 'OmniOTP Disabled'}
            </Switch>
          </div>

          {/* OmniOTP Configuration Inputs */}
          <div className="grid grid-cols-1 gap-6 pt-2 md:grid-cols-3">
            <div className="md:col-span-2">
              <Input
                label="OmniOTP Service URL (POST Endpoint) *"
                className={fieldClass}
                value={omniOtpApiUrl}
                onChange={setOmniOtpApiUrl}
                placeholder="https://omniotp.onrender.com"
                className-field="font-mono"
              />
              <p className="mt-1 text-body-2-regular text-text-tertiary">
                Dispatches to <code className="rounded bg-background-tertiary-default px-1">/api/v1/otp/send</code> and verifies at <code className="rounded bg-background-tertiary-default px-1">/api/v1/otp/verify</code>
              </p>
            </div>

            <Input
              label="App Name Tag"
              className={fieldClass}
              value={omniOtpAppName}
              onChange={setOmniOtpAppName}
              placeholder="RWash"
            />

            <div className="md:col-span-3 space-y-1">
              <TextField value={omniOtpApiKey} onChange={setOmniOtpApiKey} className="w-full">
                <Label>OmniOTP API Key (x-api-key) *</Label>
                <InputBase
                  type={showApiKey ? 'text' : 'password'}
                  placeholder="sk_live_omni_..."
                  leadingIcon={undefined}
                  trailingAddon={
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="flex cursor-pointer items-center pe-2 text-foreground-icon-tertiary hover:text-foreground-icon-secondary"
                      aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                    >
                      {showApiKey ? <RiEyeOffLine className="size-4" aria-hidden /> : <RiEyeLine className="size-4" aria-hidden />}
                    </button>
                  }
                />
              </TextField>
            </div>

            <Input
              label="Turnstile Site Key (public)"
              className={fieldClass}
              value={captchaSiteKey}
              onChange={setCaptchaSiteKey}
              placeholder="1x00000000000000000000AA"
              inputDir="ltr"
            />

            <TextField
              value={captchaSecretKey}
              onChange={setCaptchaSecretKey}
              className="w-full"
            >
              <Label>Turnstile Secret Key (server only)</Label>
              <InputBase
                type={showApiKey ? 'text' : 'password'}
                placeholder="Cloudflare Turnstile secret key"
                dir="ltr"
              />
            </TextField>
          </div>

          {/* Health Check and Test SMS */}
          <Divider />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              variant="secondary"
              className="w-full whitespace-nowrap sm:w-auto"
              disabled={checkingHealth}
              onClick={handleCheckHealth}
              leadingIcon={RiRefreshLine}
            >
              {checkingHealth ? 'Testing OmniOTP...' : 'Test OmniOTP Connection'}
            </Button>

            <Input
              aria-label="Mobile number to dispatch test OTP"
              className="w-full flex-1"
              type="tel"
              value={testSmsPhone}
              onChange={setTestSmsPhone}
              placeholder="Mobile number to dispatch test OTP (e.g. 8290866520)"
            />

            <Button
              variant="primary"
              className="w-full whitespace-nowrap sm:w-auto"
              disabled={sendingTestSms}
              onClick={handleSendTestSms}
              leadingIcon={RiSendPlaneLine}
            >
              {sendingTestSms ? 'Dispatching...' : 'Send Test OTP via POST'}
            </Button>
          </div>

          {/* Health Status Result Notice */}
          {healthStatus.status !== 'idle' && (
            <div className={cx(
              'flex items-start gap-2 rounded-xl border p-3.5 text-body-2-medium',
              healthStatus.status === 'ok'
                ? 'border-status-lime-border bg-status-lime-background text-status-lime-text'
                : 'border-status-rose-border bg-status-rose-background text-status-rose-text',
            )}>
              {healthStatus.status === 'ok'
                ? <RiCheckboxCircleFill className="mt-0.5 size-4 shrink-0" aria-hidden />
                : <RiErrorWarningLine className="mt-0.5 size-4 shrink-0" aria-hidden />}
              <span>{healthStatus.message}</span>
            </div>
          )}

          {/* OTP Message Template */}
          <div className="space-y-2 border-t border-separator-border pt-2">
            <label className="block text-body-2-semibold text-text-primary">
              OTP SMS Message Template
              <span className="ms-2 text-body-2-regular normal-case text-text-tertiary">
                (use <code className="rounded bg-background-tertiary-default px-1 text-status-rose-text">{'{'+'otp}'}</code> for dynamic OTP)
              </span>
            </label>
            <Textarea
              aria-label="OTP SMS Message Template"
              className={fieldClass}
              value={smsTemplate}
              onChange={setSmsTemplate}
              rows={2}
              resize="vertical"
            />
            <p className="text-body-2-medium text-text-tertiary">
              Preview: <span className="font-bold text-foreground-icon-secondary">{smsTemplate.replace('{otp}', '749216')}</span>
            </p>
          </div>
        </div>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            5. BUSINESS PROFILE, LOGO & IDENTITY
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">

          {/* Logo Management */}
          <div className={cx(cardClass, 'space-y-4 lg:col-span-5')}>
            <h3 className={sectionTitleClass}>
              <RiImageLine className="size-4 text-foreground-icon-secondary" aria-hidden />
              Brand Logo &amp; Favicon
            </h3>

            <div className="flex flex-col items-center gap-3 rounded-2xl border border-border-button-default bg-background-secondary-default p-6">
              {logoUrl ? (
                <img src={logoUrl} alt="Brand Logo" className="max-h-24 max-w-full object-contain" />
              ) : (
                <div className="flex size-16 items-center justify-center rounded-2xl bg-background-tertiary-default text-body-medium font-bold text-text-secondary">
                  RW
                </div>
              )}
              <span className="text-body-2-semibold text-text-secondary">Live Brand Symbol</span>
            </div>

            <div className="space-y-2">
              <span className={labelClass}>Upload New Logo File</span>
              <FileUpload
                allowedExtensions={['jpg', 'jpeg', 'png', 'webp', 'svg']}
                onUploadComplete={(file) => handleLogoUpload({ target: { files: [file] } } as unknown as React.ChangeEvent<HTMLInputElement>)}
              />
            </div>

            <p className="text-body-2-medium text-text-secondary">
              Upload a file to update the brand symbol. The same image is used as the favicon.
            </p>
          </div>

          {/* Business Details */}
          <div className={cx(cardClass, 'space-y-4 lg:col-span-7')}>
            <h3 className={sectionTitleClass}>General Business Info</h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Business Name *"
                isRequired
                className={fieldClass}
                value={businessName}
                onChange={setBusinessName}
                placeholder="e.g. RWash Detailing Studio"
              />
              <Input
                label="Tagline"
                className={fieldClass}
                value={tagline}
                onChange={setTagline}
                placeholder="Short brand tagline shown on receipts"
              />
              <Input
                label="Helpline Mobile"
                type="tel"
                className={fieldClass}
                value={phoneNumber}
                onChange={setPhoneNumber}
                placeholder="10-digit helpline number"
              />
              <Input
                label="WhatsApp Support"
                type="tel"
                className={fieldClass}
                value={whatsappSupportNumber}
                onChange={setWhatsappSupportNumber}
                placeholder="Country code + number, e.g. 917852081659"
              />
              <Input
                label="Service Address / Head Office"
                className="w-full sm:col-span-2"
                value={address}
                onChange={setAddress}
                placeholder="Full street address, landmark, city"
              />
              <Input
                label="UPI ID for QR Payments"
                className="w-full font-mono sm:col-span-2"
                value={upiId}
                onChange={setUpiId}
                placeholder="rwash@upi"
                inputDir="ltr"
              />
            </div>
          </div>

        </div>

        {/* Floating Bottom Save Bar */}
        <div className="sticky bottom-4 z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border-button-default bg-background-full/90 p-4 shadow-xl backdrop-blur-md sm:gap-4">
          <div className="text-body-2-semibold text-text-secondary">
            Current Preset: <span className="font-bold text-foreground-icon-secondary">{themePreset}</span>
          </div>
          <Button
            type="submit"
            variant="primary"
            leadingIcon={RiSaveLine}
            disabled={saving || uploadingLogo}
          >
            {saving ? 'Publishing Settings...' : 'Save & Publish All Changes'}
          </Button>
        </div>

      </form>
    </div>
  )
}

