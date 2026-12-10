// The Employee Engagement Survey questionnaire (owner document "Survey
// questions.docx", 2026-12): 33 statements in seven sections, English and
// Arabic verbatim. It replaces the legacy 29-question form (pmform
// Survey::index()).
//
// Each section has a category code (XXZP_SURVEY_LINES.ATTRIBUTE1) of 110-170,
// distinct from the legacy codes 10-80, so the two questionnaires never mix:
// every report reads one questionnaire's codes (QUESTIONNAIRES below; owner
// decision 2026-12-07: a year from 2026 shows this questionnaire, an earlier
// year the legacy one). LINE_ID is
// the statement number 1-33. `weight` is the section's share of the overall
// engagement score, in percent (the document's section weighting; total 100).
export const SURVEY_SECTIONS = Object.freeze([
  {
    key: 'alignment',
    code: 110,
    weight: 15,
    title: { en: 'Organizational Alignment', ar: 'الانسجام مع المنظمة' },
    questions: [
      [
        'I understand the organization’s strategic direction.',
        'أفهم التوجه الاستراتيجي للمنظمة بوضوح.',
      ],
      [
        'I understand how my work contributes to achieving the organization’s goals.',
        'أفهم كيف يساهم عملي في تحقيق أهداف المنظمة.',
      ],
      ['I am proud to work for this organization.', 'أشعر بالفخر لانتمائي إلى هذه المنظمة.'],
      [
        'I see myself working for this organization over the next two years.',
        'أرى نفسي مستمرًا في العمل مع هذه المنظمة خلال العامين القادمين.',
      ],
      ['Overall, I am satisfied with my job.', 'أشعر بالرضا بشكل عام عن وظيفتي.'],
    ],
  },
  {
    key: 'leadership',
    code: 120,
    weight: 25,
    title: { en: 'Leadership & Communication', ar: 'القيادة والتواصل' },
    questions: [
      ['My manager encourages me to perform at my best.', 'يشجعني مديري على تقديم أفضل ما لدي.'],
      [
        'My manager values my ideas and opinions.',
        'يقدّر مديري آرائي وأفكاري ويأخذها بعين الاعتبار.',
      ],
      [
        'I receive timely communication about important organizational matters.',
        'أتلقى المعلومات المتعلقة بأهم مستجدات المنظمة في الوقت المناسب.',
      ],
      [
        "I trust the decisions made by the organization's leadership.",
        'أثق بالقرارات التي تتخذها قيادة المنظمة.',
      ],
      [
        'I feel safe expressing my ideas, opinions, and concerns.',
        'أشعر بالأمان عند التعبير عن آرائي وأفكاري ومخاوفي.',
      ],
      [
        'I know whom to approach when I need information or assistance at work.',
        'أعرف الشخص أو الجهة المناسبة للتواصل معها عند حاجتي إلى معلومات أو مساعدة في العمل.',
      ],
    ],
  },
  {
    key: 'teamwork',
    code: 130,
    weight: 15,
    title: { en: 'Teamwork & Culture', ar: 'العمل الجماعي وبيئة العمل' },
    questions: [
      ['My team works well together.', 'يعمل فريقي بروح من التعاون والانسجام.'],
      ['My colleagues support me when I need assistance.', 'أحصل على الدعم من زملائي عند الحاجة.'],
      [
        'People are treated with respect regardless of their role or background.',
        'يُعامل جميع الموظفين باحترام بغض النظر عن مناصبهم أو خلفياتهم.',
      ],
      [
        'There is a positive and collaborative work environment within my team.',
        'تسود بيئة عمل إيجابية وتعاونية داخل فريقي.',
      ],
      ['My team motivates me to perform at my best.', 'يحفزني فريقي على تقديم أفضل ما لدي.'],
    ],
  },
  {
    key: 'growth',
    code: 140,
    weight: 20,
    title: { en: 'Growth & Recognition', ar: 'التطوير والتقدير' },
    questions: [
      [
        'I have opportunities to develop my career within the organization.',
        'تتوفر لي فرص للتطور والنمو الوظيفي داخل المنظمة.',
      ],
      [
        'I receive sufficient training to perform my job effectively.',
        'أتلقى التدريب الكافي لأداء عملي بكفاءة.',
      ],
      [
        'My manager provides constructive feedback that helps me improve.',
        'يقدم لي مديري ملاحظات بنّاءة تساعدني على تحسين أدائي.',
      ],
      ['Good performance is recognized and appreciated.', 'يُقدَّر الأداء الجيد ويتم الاعتراف به.'],
      [
        'I feel valued for my dedication and contribution to the organization.',
        'أشعر بأن جهودي وتفانيي ومساهماتي في المنظمة محل تقدير.',
      ],
      [
        'Promotion opportunities are fair and based on clear criteria.',
        'فرص الترقية عادلة وتستند إلى معايير واضحة.',
      ],
    ],
  },
  {
    key: 'resources',
    code: 150,
    weight: 10,
    title: { en: 'Resources & Empowerment', ar: 'الموارد والتمكين' },
    questions: [
      [
        'I have access to the information I need to perform my job effectively.',
        'تتوفر لدي المعلومات التي أحتاجها لأداء عملي بفاعلية.',
      ],
      [
        'I have the tools and resources needed to perform my job successfully.',
        'تتوفر لي الأدوات والموارد اللازمة لإنجاز عملي بنجاح.',
      ],
      [
        'I am encouraged to suggest ideas that improve our products, services, or processes.',
        'أشجَّع على تقديم أفكار ومقترحات تسهم في تحسين المنتجات أو الخدمات أو العمليات.',
      ],
      [
        'I am involved in decisions that affect my work.',
        'يتم إشراكي في القرارات التي تؤثر على عملي عند الحاجة.',
      ],
    ],
  },
  {
    key: 'wellbeing',
    code: 160,
    weight: 5,
    title: { en: 'Wellbeing', ar: 'الرفاهية والتوازن' },
    questions: [
      [
        'My workload is manageable and allows me to perform effectively.',
        'حجم العمل المكلّف به مناسب ويمكنني من أداء عملي بفاعلية.',
      ],
      [
        'My manager supports a healthy work-life balance.',
        'يدعم مديري تحقيق التوازن بين العمل والحياة الشخصية.',
      ],
      [
        'I am able to maintain a healthy balance between my work and personal life.',
        'أستطيع تحقيق توازن صحي بين عملي وحياتي الشخصية.',
      ],
      [
        'My work environment allows me to manage work-related stress effectively.',
        'تتيح لي بيئة العمل التعامل مع ضغوط العمل بفاعلية.',
      ],
    ],
  },
  {
    key: 'engagement',
    code: 170,
    weight: 10,
    title: { en: 'Overall Engagement', ar: 'الارتباط الوظيفي' },
    questions: [
      ['My work gives me a sense of purpose.', 'يمنحني عملي شعورًا بالهدف والمعنى.'],
      [
        'I would recommend this organization as a great place to work.',
        'أوصي بالمنظمة باعتبارها مكانًا مميزًا للعمل.',
      ],
      [
        'Overall, I am engaged and committed to the success of this organization.',
        'أشعر بالارتباط والالتزام تجاه نجاح هذه المنظمة.',
      ],
    ],
  },
]);

// The category codes of this questionnaire. Constants, never user input: the
// repository inlines them into its SQL.
export const CURRENT_CODES = Object.freeze(SURVEY_SECTIONS.map((section) => section.code));

// The legacy questionnaire (pmform Survey::index(), used up to 2025): 29
// statements in eight sections, category codes 10-80, LINE_ID 1-29, text
// verbatim from the CI3 form. Statements 19 and 20 (career_4, career_5) are
// reverse-scored and the sections carry no weight (the overall score is the
// plain average). Reports only; new responses always use SURVEY_SECTIONS.
export const LEGACY_SECTIONS = Object.freeze([
  {
    key: 'relation',
    code: 10,
    weight: null,
    title: { en: 'Relationship With Organization', ar: 'العلاقة مع المنظمة' },
    questions: [
      [
        'Is there a clear understanding of the strategic objectives of the organization?',
        'هل يوجد فهم واضح لأهداف المنظمة الاستراتيجية؟',
      ],
      [
        'Is your role in achieving the companys goals clear to you?',
        'هل ما يتطلبه منك دورك في تحقيق أهداف الشركة واضح بالنسبة لك؟',
      ],
      [
        'Do you believe in the existence of an opportunity for career development and growth for the individual within the company?',
        'هل تؤمن بوجود فرصة للتطور والنمو الوظيفي للفرد داخل الشركة؟',
      ],
      [
        'Will you work for the same organization in the next two years?',
        'هل ستعمل لنفس المنظمة في السنتين المقبلتين؟',
      ],
      ['Overall, are you satisfied with your job?', 'هل أنت راض عن وظيفتك في المجمل؟'],
    ],
  },
  {
    key: 'teamwork',
    code: 20,
    weight: null,
    title: { en: 'Teamwork', ar: 'العمل الجماعي' },
    questions: [
      ['Do you enjoy being on the team?', 'هل تستمتع بكونك عضو في الفريق؟'],
      [
        'Does the team inspire you to do your best at work?',
        'هل يمثل لك الفريق مصدر إلهام لتبذل ما بوسعك في العمل؟',
      ],
      [
        'Does your team provide you with support at work whenever you are in need for?',
        'هل يقدم لك فريقك الدعم في العمل كلما احتجت اليه؟',
      ],
    ],
  },
  {
    key: 'info',
    code: 30,
    weight: null,
    title: { en: 'Information', ar: 'المعلومات' },
    questions: [
      [
        'Are you struggling to get information to make better business decisions?',
        'هل تكافح للحصول على المعلومات لاتخاذ قرارات أفضل في العمل؟',
      ],
      [
        'If anything unfamiliar occurs, do you know whom to go for?',
        'إذا طرأ أي شي غير مألوف، فهل تعرف الى من تذهب لحله؟',
      ],
      [
        'Does the organization inform you of all the resources and tools to do your duties well?',
        'هل تخبرك المنظمة عن كافة الموارد والأدوات لتقوم بواجباتك بطريقة جيدة؟',
      ],
    ],
  },
  {
    key: 'official',
    code: 40,
    weight: null,
    title: { en: 'Relationship With Officials', ar: 'العلاقة مع المسؤولين' },
    questions: [
      [
        'Do your managers and superiors encourage you to do your best?',
        'هل يشجعك مديروك ورؤسائك على بذل ما بوسعك؟',
      ],
      [
        'Do you feel rewarded for your dedication and commitment to work?',
        'هل تشعر بأنك مكافأ على إخلاصك وإلتزامك تجاه العمل؟',
      ],
      [
        'Do you feel your opinions are heard and valued by your boss?',
        'هل تشعر بأن آرائك مسموعة ويقدرها رئيسك؟',
      ],
      [
        'Do you feel there is a field for personal growth, such as skill-sharpening?',
        'هل تشعر بوجود مجال للنمو الشخصي مثل صقل المهارات؟',
      ],
    ],
  },
  {
    key: 'career',
    code: 50,
    weight: null,
    title: { en: 'Passion For Career', ar: 'الشغف الوظيفي' },
    questions: [
      [
        'Are you experiencing job growth such as upgrading your skills and learning other tasks away from your usual duties?',
        'هل تشهد نمو وظيفي مثل الارتقاء بمهاراتك وتعلم المهام الأخرى بعيدا عن واجباتك المعتادة؟',
      ],
      [
        'Does management involve you when making leadership decisions?',
        'هل تقوم الإداراة بإشراكك عند إتخاذ قرارات خاصة بالقيادة؟',
      ],
      ['Do you think your manager values you?', 'هل تعتقد أن مديرك يقدرك؟'],
      [
        'Do you think you are exceeding your limits to get the job done?',
        'هل تعتقد أنك تتجاوز حدودك لإنجاز المهمة؟',
      ],
      [
        'Do you think that your job makes a positive difference in the lives of others?',
        'هل تعتقد أن وظيفتك تصنع فارق إيجابي في حياة الآخرين؟',
      ],
      [
        'Do you think you have had enough training to solve customer problems?',
        'هل تعتقد أنك حصلت على تدريب كاف لحل مشاكل العملاء؟',
      ],
      [
        'Do you think management respect your personal family time?',
        'هل تعتقد أن الإدارة تحترم الوقت العائلي الشخصي الخاص بك؟',
      ],
    ],
  },
  {
    key: 'notes',
    code: 60,
    weight: null,
    title: { en: 'Notes', ar: 'الملاحظات' },
    questions: [
      [
        'Do you receive constructive feedback from your manager?',
        'هل تتلقى ملاحظات بنّاءة من مديرك؟',
      ],
      ['Does your manager praise you when you do well?', 'هل يمتدحك مديرك عندما تقوم بعمل جيد؟'],
    ],
  },
  {
    key: 'work',
    code: 70,
    weight: null,
    title: { en: 'Work / Life Balance', ar: 'توازن العمل/الحياة' },
    questions: [
      [
        'Do you think that the work environment helps you achieve the appropriate balance between your work life and your personal life?',
        'هل تعتقد أن بيئة العمل تساعدك على تحقيق التوازن المناسب بين حياتك العملية وحياتك الشخصية؟',
      ],
      ['Is your job causing you excessive stress?', 'هل تسبب لك وظيفتك قدر مفرط من الضغوطات؟'],
      [
        'Do you think your manager realizes the right balance between work and personal life?',
        'هل تعتقد أن مديرك يدرك التوازن السليم بين الحياة العملية والحياة الشخصية؟',
      ],
    ],
  },
  {
    key: 'fairness',
    code: 80,
    weight: null,
    title: { en: 'Fairness At Work', ar: 'العدل في العمل' },
    questions: [
      [
        'Do you think your manager treats all team members equally?',
        'هل تعتقد أن مديرك يعامل جميع أعضاء الفريق بصورة متساوية؟',
      ],
      [
        'Do you think the organization has fair promotion policies for all employees?',
        'هل تعتقد أن المنظمة تمتلك سياسات ترقية عادلة لكافة الموظفين؟',
      ],
    ],
  },
]);

// The 2026 questionnaire replaced the legacy one from this survey year on.
export const NEW_QUESTIONNAIRE_YEAR = 2026;

// The questionnaires the reports can show. A report covers one questionnaire:
// a year maps to its questionnaire (versionOfYear) and "All years" is asked per
// questionnaire. Codes, slots and reverse-scored slots are constants, never
// user input.
function buildQuestionnaire({ id, label, fromYear, toYear, sections, reverseSlots, weighted }) {
  let slot = 0;

  const questions = sections.flatMap((section) =>
    section.questions.map(([en, ar], index) => {
      slot += 1;

      return Object.freeze({
        key: `${section.key}_${index + 1}`,
        slot,
        section: section.key,
        code: section.code,
        title: section.title,
        text: Object.freeze({ en, ar }),
      });
    }),
  );

  return Object.freeze({
    id,
    label,
    fromYear,
    toYear,
    weighted,
    reverseSlots: Object.freeze([...reverseSlots]),
    codes: Object.freeze(sections.map((section) => section.code)),
    sections: Object.freeze(
      sections.map((section) =>
        Object.freeze({
          key: section.key,
          code: section.code,
          weight: section.weight,
          title: section.title,
          questionCount: section.questions.length,
        }),
      ),
    ),
    questions: Object.freeze(questions),
    byKey: new Map(questions.map((question) => [question.key, question])),
    bySlot: new Map(questions.map((question) => [question.slot, question])),
  });
}

export const QUESTIONNAIRES = Object.freeze({
  v2: buildQuestionnaire({
    id: 'v2',
    label: '2026 questionnaire',
    fromYear: NEW_QUESTIONNAIRE_YEAR,
    toYear: null,
    sections: SURVEY_SECTIONS,
    reverseSlots: [],
    weighted: true,
  }),
  v1: buildQuestionnaire({
    id: 'v1',
    label: 'Legacy questionnaire',
    fromYear: null,
    toYear: NEW_QUESTIONNAIRE_YEAR - 1,
    sections: LEGACY_SECTIONS,
    reverseSlots: [19, 20],
    weighted: false,
  }),
});

export const CURRENT_VERSION = 'v2';

export const VERSION_IDS = Object.freeze(Object.keys(QUESTIONNAIRES));

export const versionOfYear = (year) => (Number(year) >= NEW_QUESTIONNAIRE_YEAR ? 'v2' : 'v1');

// The questionnaire whose category codes a stored response's lines carry.
export const versionOfCodes = (codes) =>
  codes.some((code) => QUESTIONNAIRES.v2.codes.includes(Number(code))) ? 'v2' : 'v1';
