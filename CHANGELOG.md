# Changelog

## مايك واحد لشخصين

- خيار اختياري: يتعلم صوت المضيف والضيف ويضيء دائرة المتكلم، مع أزرار يدوية احتياطية.

## فحص المايكين

- صفحة تفحص بالتجربة هل يصل كل مايك لاسلكي في قناة منفصلة.

## صوت احتياطي وتحكم أكبر

- نسخة صوت احتياطية من الميكروفونات تعيد تركيب صوت الفيديو إذا توقف محرك المزج.
- إيقاف رابط الضيف أو الجمهور يدوياً (يحتاج ملف api/livekit/token.js الجديد).
- صور كل المتحدثين من الجمهور أسفل الشاشة.
- التحكم في سرعة ووضوح حركة الخلفية.

## فحص صوت الفيديو

- مؤشر صوت أثناء تسجيل الفيديو وتنبيه إذا كان صامتاً، وإعادة تشغيل محرك الصوت إذا توقف.
- زر عند المضيف لتشغيل صوت الضيف إذا منعه المتصفح.

## العمل بدون إنترنت

- التطبيق يحفظ صفحته وملفاته وخطوطه بعد فتحه مرة واحدة مع الإنترنت، فيفتح ويسجل بدونه.

## إصلاح التطبيق المثبت وإضافات الغرفة

- حفظ الفيديو داخل تطبيق APK في مجلد Documents/MEDCAST، وإذن الميكروفون المفقود (يحتاج APK جديداً).
- اختيار جودة الفيديو 1080×1920.
- خيارات إضافية (مغلقة افتراضياً): رابط الجمهور، التفاعل بالصورة العائمة، رفع اليد والمشاركة بالصوت، صور الضيف والجمهور، إزالة المشاركين.

## Organised studio and online guests
- Side menu with separate sections; hidden sections keep running.
- Invitation link: guests get a studio-only screen with two-way audio (needs api/livekit/token.js).

## Smooth intro export
- Intro video is built frame by frame (WebCodecs) and saved as a complete MP4; episode MP4 recordings are rewritten the same way.
- Background music is separate from effects, with its own style and volume, and ducks under them.
- Calmer motion and transitions; voice-over is recorded first, then mixed in.

## غير منشور (لم يُبنَ بعد بحزم المشروع)
- استوديو المقدمة التشويقية: ثيمات قابلة للحفظ، مؤثرات صوتية وحركية، تعليق صوتي، وتسجيل فيديو.
- عودة قالب «موجة الصوت».
- أربعة قوالب، أربعة أشكال للصور، ستة ألوان، ثلاث حركات للخلفية، وكل النصوص قابلة للتغيير.
- نص البطاقة البيضاء (العنوان واسم المنصة) قابل للتغيير.
- عبارة سفلية قابلة للتغيير، ودوائر متحركة بهدوء في خلفية الملصق.
- توزيع «ملصق الجلسة الحوارية» (الافتراضي) مع اسم المنصة المختارة.
- تصميم جديد للفيديو (المتحدث في المقدمة، موجة صوت، عنوان كبير) وثيم داكن موحد للتطبيق وخط Cairo ورسائل عربية.
- مخرج البرنامج عمودي 720×1280 مع ثلاثة توزيعات: متساوٍ، المتحدث بحجم كبير، المضيف وحده.
- حالة البث «يُرسل» بدل «مباشر»، مع تأكيد يدوي لكل منصة.
- تأكيد قبل حذف التسجيلات.
- حفظ الفيديو على أجزاء أثناء التسجيل واستعادته بعد الانقطاع.
- اختياري: متغير البيئة MEDCAST_GUEST_PASSWORD في Vercel لكلمة مرور ضيف لا تتحكم بالبث. دون ضبطه لا يتغير شيء.

## 0.12.0 — Google Meet remote guest workflow
- Added a Google Meet invitation-link field with validation and an open-meeting action.
- Added a copyable remote-guest preparation checklist.
- Added a mobile navigation shortcut and desktop navigation entry for the Meet workflow.
- Documented the current integration boundary: no direct Meet participant-audio ingest, meeting control API, or automated streaming bridge is implemented in this release.
- Updated the PWA shell cache version.


## 0.9.0 — Mixer and short-form clip workflow

- Added functional Program Mix Mute/Solo faders independent of isolated microphone tracks.
- Added master output gain for the final mixed program recording.
- Added local WebM short-clip rendering from saved studio videos with vertical, square and landscape output layouts.
- Added storage quota usage display when supported by the browser.
- Pinned core toolchain versions for reproducible installs.
- Updated offline service-worker cache version and release documentation.

## 0.8.0

- Added per-microphone high-pass filtering, compression and software gain.
- Added browser noise-suppression capture option and studio appearance controls.

## 0.10.0
- Added ordered, incremental IndexedDB chunk persistence for isolated microphone tracks and Program Mix.
- Added interrupted audio-session discovery and a recovery action that rebuilds available WebM tracks.
- Added cleanup of temporary recovery chunks after successful normal finalization.
- Documented best-effort recovery limits and that visual video capture is not yet crash-recoverable.

## 0.11.0 — Phone-first PWA
- Added mobile bottom navigation and phone-optimized layouts, touch targets and safe-area spacing.
- Added 192px and 512px install icons for Android PWA installation.
- Updated manifest and service-worker registration to work from domain roots and project subpaths.
- Documented Android-first operation and the shared desktop browser experience.
- No device-level install or microphone test is claimed until verified on actual hardware.
