import { primaryLanguage } from "./fields.js";

export interface HealthSetting {
  label: string;
  text: string;
  linkText: string;
  linkUrl: string;
}

const APP_HEALTH_SECTION = "app-health";

const english = {
  label: "Send app health reports",
  text: "Anonymous reports on whether features work, so we can fix problems.",
  linkText: "Privacy policy",
};

const traditionalChinese = {
  label: "傳送應用程式運作狀況報告",
  text: "匿名報告會說明功能是否正常運作，協助我們修正問題。",
  linkText: "隱私權政策",
};

/** Holds the translations by language tag. A tag without its own takes those of its primary language, such as `pt`. */
const texts: Record<string, Omit<HealthSetting, "linkUrl">> = {
  am: {
    label: "የመተግበሪያ አሠራር ሪፖርቶችን ይላኩ",
    text: "ማንነትን የማይገልጹ ሪፖርቶች ተግባራቱ በትክክል ይሠሩ እንደሆነ ያሳያሉ፤ ይህም ችግሮችን ለመፍታት ይረዳናል።",
    linkText: "የግላዊነት መመሪያ",
  },
  ar: {
    label: "إرسال تقارير عن حالة التطبيق",
    text: "توضح تقارير مجهولة الهوية ما إذا كانت الميزات تعمل، حتى نتمكن من إصلاح المشكلات.",
    linkText: "سياسة الخصوصية",
  },
  bg: {
    label: "Изпращане на отчети за работата на приложението",
    text: "Анонимните отчети показват дали функциите работят и ни помагат да отстраняваме проблеми.",
    linkText: "Декларация за поверителност",
  },
  bn: {
    label: "অ্যাপের কার্যকারিতার প্রতিবেদন পাঠান",
    text: "ফিচারগুলো ঠিকমতো কাজ করছে কি না, তা পরিচয় প্রকাশ না করে প্রতিবেদনে জানানো হয়, যাতে আমরা সমস্যা ঠিক করতে পারি।",
    linkText: "গোপনীয়তা নীতি",
  },
  ca: {
    label: "Envia informes de funcionament",
    text: "Els informes anònims indiquen si les funcions funcionen, perquè puguem resoldre problemes.",
    linkText: "Política de privadesa",
  },
  cs: {
    label: "Odesílat zprávy o chodu aplikace",
    text: "Anonymní zprávy ukazují, zda funkce fungují, a pomáhají nám řešit problémy.",
    linkText: "Zásady ochrany soukromí",
  },
  da: {
    label: "Send rapporter om appens drift",
    text: "Anonyme rapporter viser, om funktionerne virker, så vi kan løse problemer.",
    linkText: "Privatlivspolitik",
  },
  de: {
    label: "Diagnoseberichte zur App senden",
    text: "Anonyme Berichte zeigen, ob die App-Funktionen laufen, damit wir Probleme beheben können.",
    linkText: "Datenschutzerklärung",
  },
  el: {
    label: "Αποστολή αναφορών λειτουργίας",
    text: "Οι ανώνυμες αναφορές δείχνουν αν οι λειτουργίες εκτελούνται σωστά και μας βοηθούν να λύνουμε προβλήματα.",
    linkText: "Πολιτική απορρήτου",
  },
  en: english,
  es: {
    label: "Enviar informes de diagnóstico",
    text: "Los informes anónimos indican si las funciones se ejecutan bien y nos ayudan a corregir problemas.",
    linkText: "Política de privacidad",
  },
  "es-419": {
    label: "Enviar informes de funcionamiento",
    text: "Los informes anónimos indican si las funciones se ejecutan bien y nos ayudan a solucionar problemas.",
    linkText: "Política de Privacidad",
  },
  et: {
    label: "Saada rakenduse toimimisaruandeid",
    text: "Anonüümsed aruanded näitavad, kas funktsioonid töötavad, et saaksime probleeme lahendada.",
    linkText: "Privaatsuseeskirjad",
  },
  fa: {
    label: "ارسال گزارش‌های عملکرد برنامه",
    text: "گزارش‌های ناشناس نشان می‌دهند که قابلیت‌ها درست کار می‌کنند یا نه، تا بتوانیم مشکلات را برطرف کنیم.",
    linkText: "خط‌مشی رازداری",
  },
  fi: {
    label: "Lähetä sovelluksen tilaraportteja",
    text: "Nimettömät raportit kertovat, toimivatko ominaisuudet, jotta voimme korjata ongelmat.",
    linkText: "Tietosuojakäytäntö",
  },
  fil: {
    label: "Magpadala ng ulat sa paggana ng app",
    text: "Ipinapakita ng mga anonymous na ulat kung gumagana ang mga feature, para maayos namin ang mga problema.",
    linkText: "Patakaran sa privacy",
  },
  fr: {
    label: "Envoyer des rapports de diagnostic",
    text: "Ces rapports anonymes indiquent si les fonctions marchent et nous aident à corriger les problèmes.",
    linkText: "Règles de confidentialité",
  },
  gu: {
    label: "ઍપની કામગીરીના અહેવાલ મોકલો",
    text: "સુવિધાઓ કામ કરે છે કે નહીં તે અનામી અહેવાલોથી જાણવા મળે છે, જેથી અમે સમસ્યાઓ ઉકેલી શકીએ.",
    linkText: "ગોપનીયતા નીતિ",
  },
  he: {
    label: "שליחת דוחות על תפקוד האפליקציה",
    text: "דוחות אנונימיים מראים אם התכונות פועלות, כדי שנוכל לתקן בעיות.",
    linkText: "מדיניות הפרטיות",
  },
  hi: {
    label: "ऐप के कामकाज की रिपोर्ट भेजें",
    text: "गुमनाम रिपोर्ट बताती हैं कि सुविधाएँ काम कर रही हैं या नहीं, ताकि हम समस्याएँ ठीक कर सकें।",
    linkText: "निजता नीति",
  },
  hr: {
    label: "Šalji izvješća o radu aplikacije",
    text: "Anonimna izvješća pokazuju rade li funkcije i pomažu nam otkloniti probleme.",
    linkText: "Pravila o privatnosti",
  },
  hu: {
    label: "Működési jelentések küldése",
    text: "A névtelen jelentések megmutatják, működnek-e a funkciók, így javíthatjuk a hibákat.",
    linkText: "Adatvédelmi irányelvek",
  },
  id: {
    label: "Kirim laporan kondisi aplikasi",
    text: "Laporan anonim menunjukkan apakah fitur berfungsi, agar kami bisa memperbaiki masalah.",
    linkText: "Kebijakan privasi",
  },
  it: {
    label: "Invia rapporti diagnostici",
    text: "I rapporti anonimi indicano se le funzioni vanno come previsto e ci aiutano a risolvere i problemi.",
    linkText: "Norme sulla privacy",
  },
  ja: {
    label: "アプリの動作レポートを送信",
    text: "機能が正常に動作するかを匿名で報告し、問題の修正に役立てます。",
    linkText: "プライバシー ポリシー",
  },
  kn: {
    label: "ಆ್ಯಪ್ ಕಾರ್ಯನಿರ್ವಹಣೆಯ ವರದಿಗಳನ್ನು ಕಳುಹಿಸಿ",
    text: "ವೈಶಿಷ್ಟ್ಯಗಳು ಕೆಲಸ ಮಾಡುತ್ತಿವೆಯೇ ಎಂಬುದನ್ನು ಅನಾಮಧೇಯ ವರದಿಗಳು ತಿಳಿಸುತ್ತವೆ. ಇದರಿಂದ ಸಮಸ್ಯೆಗಳನ್ನು ಸರಿಪಡಿಸಬಹುದು.",
    linkText: "ಗೌಪ್ಯತಾ ನೀತಿ",
  },
  ko: {
    label: "앱 작동 상태 보고서 보내기",
    text: "기능이 제대로 작동하는지 알리는 익명 보고서는 문제 해결에 도움이 됩니다.",
    linkText: "개인정보처리방침",
  },
  lt: {
    label: "Siųsti veikimo ataskaitas",
    text: "Anoniminės ataskaitos rodo, ar funkcijos veikia, kad galėtume išspręsti problemas.",
    linkText: "Privatumo politika",
  },
  lv: {
    label: "Sūtīt lietotnes darbības pārskatus",
    text: "Anonīmi pārskati parāda, vai funkcijas darbojas, lai mēs varētu novērst problēmas.",
    linkText: "Konfidencialitātes politika",
  },
  ml: {
    label: "ആപ്പിന്റെ പ്രവർത്തന റിപ്പോർട്ടുകൾ അയയ്ക്കുക",
    text: "ഫീച്ചറുകൾ പ്രവർത്തിക്കുന്നുണ്ടോ എന്ന് തിരിച്ചറിയൽ വിവരങ്ങളില്ലാത്ത റിപ്പോർട്ടുകൾ അറിയിക്കുന്നു. ഇതുവഴി പ്രശ്നങ്ങൾ പരിഹരിക്കാം.",
    linkText: "സ്വകാര്യതാ നയം",
  },
  mr: {
    label: "अ‍ॅपच्या कामकाजाचे अहवाल पाठवा",
    text: "निनावी अहवालांमधून सुविधा काम करतात की नाही हे समजते. त्यामुळे आम्हाला समस्या सोडवता येतात.",
    linkText: "गोपनीयता धोरण",
  },
  ms: {
    label: "Hantar laporan keadaan aplikasi",
    text: "Laporan tanpa nama menunjukkan sama ada ciri berfungsi, supaya kami dapat menyelesaikan masalah.",
    linkText: "Dasar privasi",
  },
  nb: {
    label: "Send rapporter om appens drift",
    text: "Anonyme rapporter viser om funksjonene virker, slik at vi kan løse problemer.",
    linkText: "Personvern",
  },
  nl: {
    label: "Diagnoserapporten versturen",
    text: "Anonieme rapporten laten zien of functies werken, zodat we problemen kunnen oplossen.",
    linkText: "Privacybeleid",
  },
  pl: {
    label: "Wysyłaj raporty o działaniu aplikacji",
    text: "Anonimowe raporty pokazują, czy funkcje działają, i pomagają nam rozwiązywać problemy.",
    linkText: "Polityka prywatności",
  },
  pt: {
    label: "Enviar relatórios de funcionamento",
    text: "Relatórios anônimos mostram se os recursos funcionam e nos ajudam a corrigir problemas.",
    linkText: "Política de privacidade",
  },
  "pt-PT": {
    label: "Enviar relatórios de funcionamento",
    text: "Relatórios anónimos mostram se as funcionalidades estão a funcionar e ajudam-nos a corrigir problemas.",
    linkText: "Política de privacidade",
  },
  ro: {
    label: "Trimite rapoarte de funcționare",
    text: "Rapoartele anonime arată dacă funcțiile rulează corect și ne ajută să remediem problemele.",
    linkText: "Politica de confidențialitate",
  },
  ru: {
    label: "Отправлять отчёты о работе приложения",
    text: "Анонимные отчёты показывают, работают ли функции, и помогают нам устранять неполадки.",
    linkText: "Политика конфиденциальности",
  },
  sk: {
    label: "Odosielať správy o chode aplikácie",
    text: "Anonymné správy ukazujú, či funkcie fungujú, a pomáhajú nám riešiť problémy.",
    linkText: "Pravidlá ochrany súkromia",
  },
  sl: {
    label: "Pošiljaj poročila o delovanju aplikacije",
    text: "Anonimna poročila kažejo, ali funkcije delujejo, da lahko odpravimo težave.",
    linkText: "Pravilnik o zasebnosti",
  },
  sr: {
    label: "Шаљи извештаје о раду апликације",
    text: "Анонимни извештаји показују да ли функције раде и помажу нам да отклонимо проблеме.",
    linkText: "Политика приватности",
  },
  sv: {
    label: "Skicka diagnostikrapporter",
    text: "Anonyma rapporter visar om funktionerna fungerar, så att vi kan åtgärda problem.",
    linkText: "Integritetspolicy",
  },
  sw: {
    label: "Tuma ripoti za utendakazi wa programu",
    text: "Ripoti zisizotaja utambulisho zinaonyesha kama vipengele vinafanya kazi, ili tuweze kurekebisha matatizo.",
    linkText: "Sera ya faragha",
  },
  ta: {
    label: "செயலி நிலை அறிக்கைகளை அனுப்புங்கள்",
    text: "அம்சங்கள் செயல்படுகின்றனவா என்பதை அடையாளம் தெரிவிக்காத அறிக்கைகள் காட்டுகின்றன. இதன்மூலம் சிக்கல்களைச் சரிசெய்யலாம்.",
    linkText: "தனியுரிமைக் கொள்கை",
  },
  te: {
    label: "యాప్ పనితీరు నివేదికలను పంపండి",
    text: "ఫీచర్లు పనిచేస్తున్నాయో లేదో అజ్ఞాత నివేదికలు తెలియజేస్తాయి, తద్వారా సమస్యలను పరిష్కరించగలం.",
    linkText: "గోప్యతా పాలసీ",
  },
  th: {
    label: "ส่งรายงานสถานะการทำงานของแอป",
    text: "รายงานแบบไม่ระบุตัวตนช่วยให้เราทราบว่าฟีเจอร์ทำงานตามปกติหรือไม่ และแก้ไขปัญหาได้",
    linkText: "นโยบายความเป็นส่วนตัว",
  },
  tr: {
    label: "Uygulama durum raporlarını gönderin",
    text: "Anonim raporlar, özelliklerin çalışıp çalışmadığını gösterir ve sorunları düzeltmemize yardımcı olur.",
    linkText: "Gizlilik politikası",
  },
  uk: {
    label: "Надсилати звіти про роботу застосунку",
    text: "Анонімні звіти показують, чи працюють функції, і допомагають нам усувати проблеми.",
    linkText: "Політика конфіденційності",
  },
  vi: {
    label: "Gửi báo cáo tình trạng ứng dụng",
    text: "Báo cáo ẩn danh cho biết các tính năng có hoạt động hay không, giúp chúng tôi khắc phục sự cố.",
    linkText: "Chính sách bảo mật",
  },
  zh: {
    label: "发送应用运行状况报告",
    text: "这些匿名报告会说明功能是否正常运行，帮助我们修复问题。",
    linkText: "隐私权政策",
  },
  "zh-HK": traditionalChinese,
  "zh-TW": traditionalChinese,
  "zh-MO": traditionalChinese,
};

/**
 * Returns the texts and the link of the app health switch. `language` is what `chrome.i18n.getUILanguage()` returns. A
 * language without a translation gets English. `privacyPage` is the product's policy address without a fragment.
 */
export function healthSetting({
  language,
  privacyPage,
}: {
  language: string;
  privacyPage: string;
}): HealthSetting {
  return {
    ...(/^zh-Hant(?:-|$)/i.test(language)
      ? traditionalChinese
      : (texts[language] ?? texts[primaryLanguage(language)] ?? english)),
    linkUrl: `${privacyPage}#${APP_HEALTH_SECTION}`,
  };
}
