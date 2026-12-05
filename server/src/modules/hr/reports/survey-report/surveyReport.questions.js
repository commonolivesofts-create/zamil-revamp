// The Employee Engagement Survey questionnaire (owner document "Survey
// questions.docx", 2026-12): 33 statements in seven sections, English and
// Arabic verbatim. It replaces the legacy 29-question form (pmform
// Survey::index()).
//
// Each section has a category code (XXZP_SURVEY_LINES.ATTRIBUTE1) of 110-170,
// distinct from the legacy codes 10-80, so the two questionnaires never mix:
// the reports read only lines with these codes (see CURRENT_CODES), and legacy
// responses stay stored but unreported (owner decision 2026-12-03). LINE_ID is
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
