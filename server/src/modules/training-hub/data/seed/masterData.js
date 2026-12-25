// Master data of a new Training Hub: the IT Job Skills Matrix of the PHP application and the JSM
// workbook (5 categories, 55 skills, 12 IT positions), ported from the standalone hub's
// seed/masterdata.ts and seed.ts. No people, sessions or requests. Loaded by
// scripts/training-hub-seed-setup.js.
import { SETTINGS } from '../../trainingHub.constants.js';
import { RULE_DEFAULTS, RULE_ORDER } from '../../domain/eligibility.js';

export const CATEGORIES = [
  { id: 'beh', name: 'Behavioural skills' },
  { id: 'bas', name: 'IT basic skills' },
  { id: 'act', name: 'IT department activities' },
  { id: 'man', name: 'Managerial skills' },
  { id: 'met', name: 'Methodologies & tools' },
].map((c, i) => ({
  key: c.id,
  code: c.id.toUpperCase(),
  name: c.name,
  colorIndex: i + 1,
  sortOrder: (i + 1) * 10,
}));

const RAW_SKILLS = [
  ['beh', 'Training skills', 'Coaches and transfers knowledge to colleagues'],
  ['beh', 'Ability to organise', 'Plans own work and keeps commitments'],
  ['beh', 'Team work — average', 'Contributes inside a team setting'],
  ['beh', 'Work discipline', 'Punctuality, policy and SLA adherence'],
  ['beh', 'Team work', 'Builds collaboration across teams'],
  ['beh', 'Motivating others', 'Energises the team toward goals'],
  ['beh', 'Adapting to the changes', 'Stays effective during change'],
  ['beh', 'Target focused thinking', 'Works backwards from measurable targets'],
  ['beh', 'Self-motivation to achievements', 'Drives own development and results'],
  ['beh', 'Others — average', 'General behavioural rating'],
  ['beh', 'Communication abilities', 'Clear spoken and written communication'],
  ['bas', 'Work ethic', 'Integrity, ownership and accountability'],
  ['bas', 'IT basic skill', 'Office tools, email, ticketing, OS basics'],
  ['bas', 'Communication skills', 'Explains technical topics to business users'],
  ['act', 'Oracle Application Administration', 'EBS / Fusion setups, users, roles, patching'],
  ['act', 'Database Administration', 'Oracle DB install, tuning, security'],
  ['act', 'Virtualization', 'VMware / OCI compute administration'],
  ['act', 'Integration', 'OIC, REST/SOAP, file-based interfaces'],
  ['act', 'Backup, Recovery and Cloning', 'RMAN, Data Guard, EBS cloning'],
  ['act', 'Zamil core values and policy', 'Company values, code of conduct, IT policy'],
  ['act', 'Hazard Identification and Reporting', 'HSE hazard awareness and reporting'],
  ['act', 'Basic of First Aid', 'First responder basics'],
  ['act', 'Windows Management', 'AD, GPO, Windows server and endpoints'],
  ['act', 'Business Analyst', 'Requirements, process mapping, UAT'],
  ['act', 'Technical Support', 'L1/L2 troubleshooting for users'],
  ['act', 'IT service management', 'ITIL incident, change and problem'],
  ['act', 'Networking and wireless', 'LAN/WAN, Wi-Fi, firewalls, VPN'],
  ['act', 'Data analytics and data science', 'ADW, FDI, SQL analytics, Python'],
  ['act', 'Cybersecurity', 'Hardening, IAM, vulnerability management'],
  ['act', 'Leadership skills', 'Leads initiatives without formal authority'],
  ['act', 'Presentation skills', 'Presents to management and users'],
  ['act', 'Project Planning and Management', 'Scope, schedule, RAID, status reporting'],
  ['act', 'Application Functional Skills', 'Fusion SCM / HCM / Finance business flows'],
  ['man', 'Delegating the responsibilities', 'Assigns work with clear ownership'],
  ['man', 'Decision making', 'Makes timely, informed decisions'],
  ['man', 'Being a leader', 'Sets direction and models behaviour'],
  ['man', 'Leading a team — average', 'Day-to-day team leadership rating'],
  ['met', 'Programming', 'PL/SQL, Java, JavaScript, PHP'],
  ['met', 'Cloud Fusion SaaS', 'Fusion configuration, BIP, OTBI, HDL/FBDI'],
  ['met', 'Full stack development', 'React, Node.js, APEX, REST APIs'],
  ['met', 'Problem solving tools', '5 Whys, fishbone, A3, 8D'],
  ['met', 'AI and machine learning', 'GenAI use cases, prompt design, ML basics'],
  ['met', 'Agile / Scrum', 'Sprints, backlog, ceremonies'],
  ['met', 'ITIL 4 practices', 'Service value chain and practices'],
  ['met', 'DevOps and CI/CD', 'Git, pipelines, release automation'],
  ['met', 'Power BI / reporting', 'Dashboards, DAX, data modelling'],
  ['met', 'Oracle implementation methodology', 'OUM / AIM phases and deliverables'],
  ['met', 'Change management', 'Stakeholder readiness and adoption'],
  ['met', 'Documentation and SOPs', 'Process docs, run books, KB articles'],
  ['met', 'Vendor management', 'SLAs, contracts, partner governance'],
  ['met', 'ISO 9001 / 27001 awareness', 'Quality and information security standards'],
  ['met', 'Risk management', 'Identify, rate and mitigate risks'],
  ['met', 'Automation / RPA', 'Scripting, scheduled jobs, bots'],
  ['met', 'API design', 'Contract-first REST, versioning, security'],
  ['met', 'Low-code (Oracle APEX)', 'Rapid internal app delivery'],
];

const code = (name) =>
  name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30);
export const SKILLS = RAW_SKILLS.map(([cat, name, desc], i) => ({
  n: i + 1,
  cat,
  name,
  desc,
  code: code(name),
}));

// `core`, `sec` and `aw` are skill numbers (their order in RAW_SKILLS): required at a high level,
// optional, and awareness only. `mgmt` is the requirement of the managerial skills.
// R required, O optional, U awareness only, N not in the profile.
export const POSITIONS = [
  {
    id: 'sup',
    name: 'IT Supervisor',
    grade: 'G9',
    core: [15, 16, 19, 18, 32, 33, 26, 39],
    sec: [17, 23, 27, 29, 24, 28, 38, 47, 48, 51],
    aw: [25, 40, 41, 45, 46],
    mgmt: 'R',
  },
  {
    id: 'mgr',
    name: 'IT Manager',
    grade: 'G11',
    core: [32, 26, 29, 30, 31, 51, 49],
    sec: [15, 24, 28, 33, 39, 48, 53],
    aw: [16, 17, 18, 19, 27, 38, 42],
    mgmt: 'R',
  },
  {
    id: 'ora',
    name: 'Oracle Applications Lead',
    grade: 'G9',
    core: [15, 33, 39, 18, 24, 48],
    sec: [16, 19, 32, 38, 40, 55, 28],
    aw: [29, 26, 46, 47],
    mgmt: 'O',
  },
  {
    id: 'fun',
    name: 'ERP Functional Consultant',
    grade: 'G8',
    core: [33, 24, 39, 50],
    sec: [28, 32, 31, 48, 49],
    aw: [15, 18, 38, 47],
    mgmt: 'U',
  },
  {
    id: 'dba',
    name: 'Database Administrator',
    grade: 'G8',
    core: [16, 19, 15, 17],
    sec: [29, 38, 54, 27, 45],
    aw: [18, 28, 46],
    mgmt: 'U',
  },
  {
    id: 'net',
    name: 'Network Engineer',
    grade: 'G7',
    core: [27, 29, 23],
    sec: [17, 26, 25, 54],
    aw: [16, 45, 52],
    mgmt: 'U',
  },
  {
    id: 'sys',
    name: 'System Administrator',
    grade: 'G7',
    core: [23, 17, 25, 26],
    sec: [27, 29, 19, 54],
    aw: [16, 45],
    mgmt: 'U',
  },
  {
    id: 'hel',
    name: 'Helpdesk Technician',
    grade: 'G5',
    core: [25, 13, 23],
    sec: [26, 27, 50],
    aw: [29],
    mgmt: 'N',
  },
  {
    id: 'dev',
    name: 'Software Developer',
    grade: 'G7',
    core: [38, 40, 55, 18, 54],
    sec: [44, 46, 16, 42, 43],
    aw: [24, 29, 47],
    mgmt: 'U',
  },
  {
    id: 'ba',
    name: 'Business Analyst',
    grade: 'G7',
    noProfile: true,
    core: [24, 33, 50, 31],
    sec: [28, 32, 47, 49],
    aw: [39, 44],
    mgmt: 'U',
  },
  {
    id: 'da',
    name: 'Data Analyst',
    grade: 'G7',
    core: [28, 47, 38],
    sec: [39, 42, 24],
    aw: [16, 29],
    mgmt: 'U',
  },
  {
    id: 'sec',
    name: 'Cybersecurity Specialist',
    grade: 'G8',
    noProfile: true,
    core: [29, 27, 52],
    sec: [23, 26, 53, 54],
    aw: [16, 17, 45],
    mgmt: 'U',
  },
];

/** Company values, hazard reporting and first aid: required for every position. */
const MANDATORY = [20, 21, 22];
const LEVELS = Object.freeze({
  level1: 'Basic — needs guidance, knows the concepts',
  level2: 'Intermediate — works independently on routine tasks',
  level3: 'Advanced — handles complex cases, guides others',
  level4: 'Expert — sets standards, recognised authority',
});

function requirementOf(p, s) {
  if (p.noProfile) return ['N', 0];
  if (s.cat === 'beh') {
    if ([1, 6].includes(s.n) && p.mgmt !== 'R') return p.mgmt === 'O' ? ['O', 2] : ['U', 1];
    return ['R', p.mgmt === 'R' ? 3 : 2];
  }
  if (s.cat === 'bas') return ['R', p.id === 'hel' ? 2 : 3];
  if (MANDATORY.includes(s.n)) return ['R', s.n === 20 ? 2 : 1];
  if (s.cat === 'man') return [p.mgmt, { R: 3, O: 2, U: 1, N: 0 }[p.mgmt]];
  if (p.core.includes(s.n)) return ['R', ['G9', 'G11'].includes(p.grade) ? 4 : 3];
  if (p.sec.includes(s.n)) return ['O', 2];
  if (p.aw.includes(s.n)) return ['U', 1];
  return ['N', 0];
}

/** position id -> [{ n, requirement, level, critical }], the same on every run. */
export function buildProfiles() {
  // The hub picked the critical ones with this fixed sequence; the order of the calls matters.
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Object.fromEntries(
    POSITIONS.map((p) => [
      p.id,
      SKILLS.map((s) => {
        const [requirement, level] = requirementOf(p, s);
        const critical = requirement === 'R' && p.core.includes(s.n) && next() > 0.45;
        return { n: s.n, requirement, level, critical };
      }).filter((row) => row.requirement !== 'N'),
    ]),
  );
}

/** What the tables hold, and what seedMaster() would add. */
export async function describeMaster(store) {
  const present = {};
  // One at a time: seedMaster() asks on its single open connection.
  for (const table of ['categories', 'skills', 'positions', 'rules', 'settings']) {
    present[table] = await store.count(table);
  }
  return {
    present,
    // A library somebody has started is theirs: never mixed with this one.
    library: !present.categories && !present.skills && !present.positions,
    master: {
      categories: CATEGORIES.length,
      skills: SKILLS.length,
      positions: POSITIONS.length,
    },
  };
}

/**
 * Loads the library and positions into an empty hub, and the eligibility rules and settings that
 * have no row yet. Nothing that exists is changed, so it can be run again.
 * `approveProfiles`: positions start with version 1 approved, so requests work at once; without
 * it they start as drafts for their owners to review and submit.
 */
export async function seedMaster(store, { approveProfiles = false, now = new Date() } = {}) {
  const at = now.toISOString();
  return store.tx(async () => {
    const { library } = await describeMaster(store);
    if (library) await seedLibrary(store, { approveProfiles, at });

    const added = { library, rules: 0, settings: 0 };
    const ruleCodes = new Set((await store.find('rules')).map((r) => r.ruleCode));
    for (const [sortOrder, ruleCode] of RULE_ORDER.entries()) {
      if (ruleCodes.has(ruleCode)) continue;
      const rule = RULE_DEFAULTS[ruleCode];
      await store.insert('rules', {
        ruleCode,
        enabledFlag: rule.enabled,
        severity: rule.severity,
        paramValue: rule.param,
        sortOrder,
        updatedAt: at,
      });
      added.rules++;
    }
    const settingKeys = new Set((await store.find('settings')).map((s) => s.settingKey));
    const mandatory = MANDATORY.map((n) => SKILLS[n - 1].code).join(',');
    for (const [settingKey, setting] of Object.entries(SETTINGS)) {
      if (settingKeys.has(settingKey)) continue;
      const settingValue =
        library && settingKey === 'JSM_MANDATORY_SKILLS' ? mandatory : setting.def;
      await store.insert('settings', { settingKey, settingValue, updatedAt: at });
      added.settings++;
    }
    return added;
  });
}

async function seedLibrary(store, { approveProfiles, at }) {
  const categoryIds = {};
  for (const { key, ...category } of CATEGORIES) {
    categoryIds[key] = (await store.insert('categories', category)).id;
  }
  const skillIds = {};
  for (const s of SKILLS) {
    const skill = await store.insert('skills', {
      code: s.code,
      name: s.name,
      categoryId: categoryIds[s.cat],
      description: s.desc,
      ...LEVELS,
      activeFlag: true,
      createdAt: at,
    });
    skillIds[s.n] = skill.id;
  }
  const profiles = buildProfiles();
  for (const p of POSITIONS) {
    const approved = approveProfiles && !p.noProfile;
    const { id: positionId } = await store.insert('positions', {
      name: p.name,
      grade: p.grade,
      departmentName: 'IT Department',
      ownerPersonId: null,
      statusCode: approved ? 'APPROVED' : 'DRAFT',
      versionNo: approved ? 1 : 0,
      approvedAt: approved ? at : null,
      requestLimit: p.id === 'hel' ? 6 : null,
      createdAt: at,
      updatedAt: at,
    });
    await store.insert('positionJobs', { positionId, jobName: p.name });
    for (const row of profiles[p.id]) {
      const skill = {
        positionId,
        skillId: skillIds[row.n],
        requirementCode: row.requirement,
        targetLevel: row.level,
        criticalFlag: row.critical,
      };
      await store.insert('positionSkills', skill);
      if (approved) await store.insert('positionSkillsApproved', { ...skill, versionNo: 1 });
    }
  }
}
