// Canonical survey question texts, copied verbatim from the legacy form
// (pmform_codebase/controllers/Survey.php index(): English and Arabic arrays).
// Keyed by section; the array position is the question number within the
// section (relation_1 = relation[0]). The report SQL keys off LINE_ID, so the
// texts are only shown and stored, never matched.
export const QUESTION_TEXTS = Object.freeze({
  relation: {
    en: [
      'Is there a clear understanding of the strategic objectives of the organization?',
      'Is your role in achieving the companys goals clear to you?',
      'Do you believe in the existence of an opportunity for career development and growth for the individual within the company?',
      'Will you work for the same organization in the next two years?',
      'Overall, are you satisfied with your job?',
    ],
    ar: [
      'هل يوجد فهم واضح لأهداف المنظمة الاستراتيجية؟',
      'هل ما يتطلبه منك دورك في تحقيق أهداف الشركة واضح بالنسبة لك؟',
      'هل تؤمن بوجود فرصة للتطور والنمو الوظيفي للفرد داخل الشركة؟',
      'هل ستعمل لنفس المنظمة في السنتين المقبلتين؟',
      'هل أنت راض عن وظيفتك في المجمل؟',
    ],
  },
  teamwork: {
    en: [
      'Do you enjoy being on the team?',
      'Does the team inspire you to do your best at work?',
      'Does your team provide you with support at work whenever you are in need for?',
    ],
    ar: [
      'هل تستمتع بكونك عضو في الفريق؟',
      'هل يمثل لك الفريق مصدر إلهام لتبذل ما بوسعك في العمل؟',
      'هل يقدم لك فريقك الدعم في العمل كلما احتجت اليه؟',
    ],
  },
  info: {
    en: [
      'Are you struggling to get information to make better business decisions?',
      'If anything unfamiliar occurs, do you know whom to go for?',
      'Does the organization inform you of all the resources and tools to do your duties well?',
    ],
    ar: [
      'هل تكافح للحصول على المعلومات لاتخاذ قرارات أفضل في العمل؟',
      'إذا طرأ أي شي غير مألوف، فهل تعرف الى من تذهب لحله؟',
      'هل تخبرك المنظمة عن كافة الموارد والأدوات لتقوم بواجباتك بطريقة جيدة؟',
    ],
  },
  official: {
    en: [
      'Do your managers and superiors encourage you to do your best?',
      'Do you feel rewarded for your dedication and commitment to work?',
      'Do you feel your opinions are heard and valued by your boss?',
      'Do you feel there is a field for personal growth, such as skill-sharpening?',
    ],
    ar: [
      'هل يشجعك مديروك ورؤسائك على بذل ما بوسعك؟',
      'هل تشعر بأنك مكافأ على إخلاصك وإلتزامك تجاه العمل؟',
      'هل تشعر بأن آرائك مسموعة ويقدرها رئيسك؟',
      'هل تشعر بوجود مجال للنمو الشخصي مثل صقل المهارات؟',
    ],
  },
  career: {
    en: [
      'Are you experiencing job growth such as upgrading your skills and learning other tasks away from your usual duties?',
      'Does management involve you when making leadership decisions?',
      'Do you think your manager values you?',
      'Do you think you are exceeding your limits to get the job done?',
      'Do you think that your job makes a positive difference in the lives of others?',
      'Do you think you have had enough training to solve customer problems?',
      'Do you think management respect your personal family time?',
    ],
    ar: [
      'هل تشهد نمو وظيفي مثل الارتقاء بمهاراتك وتعلم المهام الأخرى بعيدا عن واجباتك المعتادة؟',
      'هل تقوم الإداراة بإشراكك عند إتخاذ قرارات خاصة بالقيادة؟',
      'هل تعتقد أن مديرك يقدرك؟',
      'هل تعتقد أنك تتجاوز حدودك لإنجاز المهمة؟',
      'هل تعتقد أن وظيفتك تصنع فارق إيجابي في حياة الآخرين؟',
      'هل تعتقد أنك حصلت على تدريب كاف لحل مشاكل العملاء؟',
      'هل تعتقد أن الإدارة تحترم الوقت العائلي الشخصي الخاص بك؟',
    ],
  },
  notes: {
    en: [
      'Do you receive constructive feedback from your manager?',
      'Does your manager praise you when you do well?',
    ],
    ar: ['هل تتلقى ملاحظات بنّاءة من مديرك؟', 'هل يمتدحك مديرك عندما تقوم بعمل جيد؟'],
  },
  work: {
    en: [
      'Do you think that the work environment helps you achieve the appropriate balance between your work life and your personal life?',
      'Is your job causing you excessive stress?',
      'Do you think your manager realizes the right balance between work and personal life?',
    ],
    ar: [
      'هل تعتقد أن بيئة العمل تساعدك على تحقيق التوازن المناسب بين حياتك العملية وحياتك الشخصية؟',
      'هل تسبب لك وظيفتك قدر مفرط من الضغوطات؟',
      'هل تعتقد أن مديرك يدرك التوازن السليم بين الحياة العملية والحياة الشخصية؟',
    ],
  },
  fairness: {
    en: [
      'Do you think your manager treats all team members equally?',
      'Do you think the organization has fair promotion policies for all employees?',
    ],
    ar: [
      'هل تعتقد أن مديرك يعامل جميع أعضاء الفريق بصورة متساوية؟',
      'هل تعتقد أن المنظمة تمتلك سياسات ترقية عادلة لكافة الموظفين؟',
    ],
  },
});
