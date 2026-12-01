package com.daftardari.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Telephony
import androidx.core.app.NotificationCompat
import org.json.JSONArray
import org.json.JSONObject

class SmsBroadcastReceiver : BroadcastReceiver() {

    companion object {
        const val PREFS_NAME = "daftardari_prefs"
        const val KEY_MODE = "auto_sms_mode" // "off" | "queue" | "instant"
        const val KEY_QUEUE = "pending_sms_queue"
        const val ACTION_SMS_EVENT = "com.daftardari.app.SMS_EVENT"
        private const val CHANNEL_ID = "daftardari_bank_sms"

        private fun normalizeForMatch(text: String): String {
            val normalized = text
                .replace('ي', 'ی')
                .replace('ك', 'ک')
                .replace('٬', ',')
                .replace('،', ',')
                .replace('‌', ' ')

            return buildString(normalized.length) {
                for (ch in normalized) {
                    when (ch) {
                        in '۰'..'۹' -> append(('0'.code + (ch.code - '۰'.code)).toChar())
                        in '٠'..'٩' -> append(('0'.code + (ch.code - '٠'.code)).toChar())
                        else -> append(ch)
                    }
                }
            }
        }

        fun detectBankName(text: String, sender: String = ""): String {
            val ascii = normalizeForMatch(text)
            val senderLower = sender.trim().lowercase()

            // 1. Check 8-digit / 6-digit Iranian card BIN prefixes in text
            val binMap = listOf(
                "62198619" to "بلو بانک",
                "603799" to "بانک ملی",
                "170019" to "بانک ملی",
                "589905" to "بانک ملی",
                "610433" to "بانک ملت",
                "991975" to "بانک ملت",
                "603769" to "بانک صادرات",
                "627353" to "بانک تجارت",
                "585983" to "بانک تجارت",
                "589210" to "بانک سپه",
                "627381" to "بانک سپه",
                "639370" to "بانک سپه",
                "636949" to "بانک سپه",
                "639599" to "بانک سپه",
                "505801" to "بانک سپه",
                "603770" to "بانک کشاورزی",
                "639217" to "بانک کشاورزی",
                "628023" to "بانک مسکن",
                "621986" to "بانک سامان",
                "502229" to "بانک پاسارگاد",
                "639347" to "بانک پاسارگاد",
                "622106" to "بانک پارسیان",
                "639194" to "بانک پارسیان",
                "627884" to "بانک پارسیان",
                "504172" to "بانک رسالت",
                "606373" to "بانک مهر ایران",
                "636214" to "بانک آینده",
                "504706" to "بانک شهر",
                "502806" to "بانک شهر",
                "639346" to "بانک سینا",
                "502938" to "بانک دی",
                "627412" to "بانک اقتصاد نوین",
                "639607" to "بانک سرمایه",
                "505416" to "بانک گردشگری",
                "589463" to "بانک رفاه",
                "627488" to "بانک کارآفرین",
                "502910" to "بانک کارآفرین",
                "505785" to "بانک ایران زمین",
                "627760" to "پست بانک",
                "502908" to "بانک توسعه تعاون",
                "585947" to "بانک خاورمیانه",
                "627648" to "بانک توسعه صادرات",
                "207177" to "بانک توسعه صادرات",
                "627961" to "بانک صنعت و معدن"
            )
            for ((bin, name) in binMap) {
                if (ascii.contains(bin)) return name
            }

            // 2. Check known bank sender IDs / shortcodes
            val senderMap = listOf(
                listOf("melli", "bankmelli", "bmi", "9820002000", "983000711") to "بانک ملی",
                listOf("mellat", "bankmellat") to "بانک ملت",
                listOf("saderat", "bsi", "sepehr") to "بانک صادرات",
                listOf("tejarat", "banktejarat") to "بانک تجارت",
                listOf("sepah", "banksepah", "omidbank") to "بانک سپه",
                listOf("keshavarzi", "bki") to "بانک کشاورزی",
                listOf("maskan", "bankmaskan") to "بانک مسکن",
                listOf("blubank", "blu") to "بلو بانک",
                listOf("saman", "samanbank", "sb24") to "بانک سامان",
                listOf("pasargad", "bpi", "wepod") to "بانک پاسارگاد",
                listOf("parsian", "pec") to "بانک پارسیان",
                listOf("resalat", "rqbank") to "بانک رسالت",
                listOf("mehriran", "qmb") to "بانک مهر ایران",
                listOf("ayandeh", "ba24") to "بانک آینده",
                listOf("shahr", "shahrbank") to "بانک شهر",
                listOf("sina", "sinabank") to "بانک سینا",
                listOf("daybank") to "بانک دی",
                listOf("enbank", "eghtesad") to "بانک اقتصاد نوین",
                listOf("sarmayeh") to "بانک سرمایه",
                listOf("gardeshgari", "tourism") to "بانک گردشگری",
                listOf("refah", "refahbank") to "بانک رفاه",
                listOf("karafarin") to "بانک کارآفرین",
                listOf("iranzamin") to "بانک ایران زمین",
                listOf("postbank") to "پست بانک",
                listOf("ttbank", "taavon") to "بانک توسعه تعاون"
            )
            if (senderLower.isNotEmpty()) {
                for ((keys, name) in senderMap) {
                    if (keys.any { senderLower.contains(it) }) return name
                }
            }

            // 3. Check Persian bank names in SMS body
            val textPatterns = listOf(
                Regex("""بلو\s*بانک|بلوبانک""") to "بلو بانک",
                Regex("""بانک\s+ملی|بام\s+ملی""") to "بانک ملی",
                Regex("""بانک\s+ملت""") to "بانک ملت",
                Regex("""بانک\s+صادرات|سپهر\s+صادرات""") to "بانک صادرات",
                Regex("""بانک\s+تجارت""") to "بانک تجارت",
                Regex("""بانک\s+سپه|امید\s*بانک""") to "بانک سپه",
                Regex("""بانک\s+کشاورزی""") to "بانک کشاورزی",
                Regex("""بانک\s+مسکن""") to "بانک مسکن",
                Regex("""بانک\s+سامان""") to "بانک سامان",
                Regex("""بانک\s+پاسارگاد|ویپاد""") to "بانک پاسارگاد",
                Regex("""بانک\s+پارسیان""") to "بانک پارسیان",
                Regex("""بانک\s+رسالت""") to "بانک رسالت",
                Regex("""مهر\s*ایران|قرض\s*الحسنه\s*مهر""") to "بانک مهر ایران",
                Regex("""بانک\s+آینده""") to "بانک آینده",
                Regex("""بانک\s+شهر|شهرنت""") to "بانک شهر",
                Regex("""بانک\s+سینا""") to "بانک سینا",
                Regex("""بانک\s+دی""") to "بانک دی",
                Regex("""اقتصاد\s*نوین""") to "بانک اقتصاد نوین",
                Regex("""بانک\s+سرمایه""") to "بانک سرمایه",
                Regex("""بانک\s+گردشگری""") to "بانک گردشگری",
                Regex("""بانک\s+رفاه""") to "بانک رفاه",
                Regex("""بانک\s+کارآفرین""") to "بانک کارآفرین",
                Regex("""ایران\s*زمین""") to "بانک ایران زمین",
                Regex("""پست\s*بانک""") to "پست بانک",
                Regex("""توسعه\s+تعاون""") to "بانک توسعه تعاون",
                Regex("""بانک\s+خاورمیانه""") to "بانک خاورمیانه",
                Regex("""توسعه\s+صادرات""") to "بانک توسعه صادرات",
                Regex("""صنعت\s+و\s+معدن""") to "بانک صنعت و معدن"
            )
            for ((regex, name) in textPatterns) {
                if (regex.containsMatchIn(ascii)) return name
            }

            // Fallback: generic "بانک X"
            val genericBank = Regex("""بانک\s+([^\s،,:\n]{2,15})""").find(ascii)
            if (genericBank != null) {
                val word = genericBank.groupValues[1]
                if (word !in listOf("مرکزی", "داری", "شما", "خود", "های")) {
                    return "بانک $word"
                }
            }
            return ""
        }

        fun isLikelyBankSms(text: String, sender: String = ""): Boolean {
            val cleanSender = normalizeForMatch(sender).replace(Regex("""[\s-]"""), "")
            // Personal 11-digit Iranian mobile numbers never send real bank transaction SMS
            if (Regex("""^(?:\+98|0098|0)?9\d{9}$""").matches(cleanSender)) {
                return false
            }

            val ascii = normalizeForMatch(text)
            val lower = ascii.lowercase()

            // 1. Reject OTP / verification / promo / operator / store SMS unless it has a clear balance AND signed/bank structure
            val hasBalanceWord = ascii.contains("مانده") || ascii.contains("موجودی")
            val hasSignedAmount = Regex("""[+-]\s*\d{1,3}(?:,\d{3})+|\d{1,3}(?:,\d{3})+\s*[+-]""").containsMatchIn(ascii)
            val otpOrAdKeywords = listOf(
                "رمز پویا", "رمز دوم", "رمز یکبار", "کد تایید", "کد تأیید", "کد ورود",
                "کد فعال", "کد احراز", "کد امنیتی", "محرمانه", "در اختیار دیگران",
                "otp", "verification", "لغو 11", "لغو11", "جشنواره", "قرعه کشی",
                "تخفیف", "بسته اینترنت", "بسته مکالمه", "شارژ شگفت", "ایرانسل",
                "همراه اول", "رایتل", "دیجی کالا", "اسنپ", "تپسی", "باسلام",
                "سفارش شما", "کد رهگیری", "مرسوله", "کیف پول", "جایزه", "باشگاه مشتریان",
                "وام بدون ضامن", "کارت اعتباری", "ثبت نام"
            )
            if (otpOrAdKeywords.any { lower.contains(it) }) {
                if (!(hasBalanceWord && hasSignedAmount)) {
                    return false
                }
            }

            // 2. Must contain a real formatted money amount (comma-separated >=1,000 OR >=4 digits with currency/مبلغ)
            val hasCommaAmount = Regex("""\b\d{1,3}(?:,\d{3})+\b""").containsMatchIn(ascii)
            val hasCurrencyAmount = Regex("""\d{4,}\s*(?:ریال|تومان)""").containsMatchIn(ascii)
            val hasExplicitAmount = Regex("""مبلغ[:\s]*[\d,]{4,}""").containsMatchIn(ascii)
            if (!hasCommaAmount && !hasCurrencyAmount && !hasExplicitAmount) {
                return false
            }

            // 3. Must have genuine banking transaction signals (avoid matching generic store/ad "خرید + تومان")
            val strictBankActions = listOf(
                "واریز", "برداشت", "انتقال", "پایانه", "خودپرداز",
                "بدهکار", "بستانکار", "کسر از حساب", "افزایش موجودی",
                "شبا", "پایا", "ساتنا", "سود سپرده"
            )
            val accountKeywords = listOf("حساب", "کارت", "سپرده", "شبا")
            val hasStrictAction = strictBankActions.any { ascii.contains(it) }
            val hasPurchase = ascii.contains("خرید")
            val hasAccount = accountKeywords.any { ascii.contains(it) }
            val detectedBank = detectBankName(ascii, sender)
            val hasBank = detectedBank.isNotEmpty() || ascii.contains("بانک")
            val hasCurrency = ascii.contains("ریال") || ascii.contains("تومان")

            // Strong transaction patterns:
            // A) Has balance word ("مانده"/"موجودی") + (strict action OR purchase OR signed amount OR account/bank)
            if (hasBalanceWord && (hasStrictAction || hasPurchase || hasSignedAmount || hasAccount || hasBank)) {
                return true
            }
            // B) Has signed amount (+/-) + (strict action OR account OR bank)
            if (hasSignedAmount && (hasStrictAction || hasAccount || hasBank)) {
                return true
            }
            // C) Has strict bank action (واریز/برداشت/انتقال/پایانه/...) + (account OR bank) + (currency OR comma amount)
            if (hasStrictAction && (hasAccount || hasBank) && (hasCurrency || hasCommaAmount)) {
                return true
            }
            // D) Has "خرید" + (account OR detectedBank) + comma/currency amount (e.g. "خرید با کارت ... بانک ... مبلغ ...")
            if (hasPurchase && hasAccount && hasBank && (hasCurrency || hasCommaAmount)) {
                return true
            }

            return false
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val mode = prefs.getString(KEY_MODE, "queue") ?: "queue"
        if (mode == "off") return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        val fullBody = StringBuilder()
        var sender = ""
        var timestamp = System.currentTimeMillis()
        for (msg in messages) {
            if (sender.isEmpty()) sender = msg.displayOriginatingAddress ?: ""
            fullBody.append(msg.displayMessageBody ?: "")
            if (msg.timestampMillis > 0) timestamp = msg.timestampMillis
        }

        val bodyText = fullBody.toString().trim()
        if (bodyText.isEmpty() || !isLikelyBankSms(bodyText, sender)) return

        val bankName = detectBankName(bodyText, sender)
        val smsObj = JSONObject().apply {
            put("id", "${timestamp}_${bodyText.hashCode()}")
            put("sender", sender)
            put("body", bodyText)
            put("timestamp", timestamp)
            if (bankName.isNotEmpty()) put("bankName", bankName)
        }

        // Save into SharedPreferences queue so even if app is closed, it processes on next open
        val existingRaw = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
        val queue = try { JSONArray(existingRaw) } catch (e: Exception) { JSONArray() }
        queue.put(smsObj)
        // Keep last 100 items max
        val trimmed = JSONArray()
        val start = maxOf(0, queue.length() - 100)
        for (i in start until queue.length()) {
            trimmed.put(queue.get(i))
        }
        prefs.edit().putString(KEY_QUEUE, trimmed.toString()).apply()

        // Notify live MainActivity if foregrounded
        val liveIntent = Intent(ACTION_SMS_EVENT).apply {
            setPackage(context.packageName)
            putExtra("sms_json", smsObj.toString())
        }
        context.sendBroadcast(liveIntent)

        // Show notification
        showNotification(context, mode, bankName.ifEmpty { sender }, bodyText)
    }

    private fun showNotification(context: Context, mode: String, bankOrSender: String, body: String) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID,
                "پیامک‌های بانکی دفترداری",
                NotificationManager.IMPORTANCE_DEFAULT
            )
            nm.createNotificationChannel(ch)
        }

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("open_sms_tab", true)
        }
        val pi = PendingIntent.getActivity(
            context,
            (System.currentTimeMillis() % Int.MAX_VALUE).toInt(),
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (mode == "instant") {
            if (bankOrSender.isNotBlank()) "تراکنش $bankOrSender آماده ثبت" else "تراکنش بانکی آماده ثبت خودکار"
        } else {
            if (bankOrSender.isNotBlank()) "پیامک بانکی جدید ($bankOrSender)" else "پیامک بانکی جدید"
        }
        val preview = if (body.length > 90) body.take(90) + "…" else body

        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle(title)
            .setContentText(preview)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()

        nm.notify((System.currentTimeMillis() % 100000).toInt(), notif)
    }
}
