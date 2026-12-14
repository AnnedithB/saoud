/**
 * Single source of truth for all site copy.
 *
 * Rules (see docs/creative-direction.md and docs/private/source-of-truth.md):
 *  - Only facts corroborated by the CV set / experience letter. Conservative wording wins.
 *  - No unconfirmed percentages or counts, no "Senior", no carrier names, no phone/CNIC/CGPA.
 *  - Prismix is "in development". Belle is not described as live.
 *  - The metaphor (the Exchange) decorates facts; every fact is stated plainly here.
 */

export const site = {
  name: 'Saoud Ahmed',
  role: 'Backend & systems engineer',
  location: 'Islamabad, Pakistan',
  /** Headline (iteration 4): concrete, true of the profile (validated migration: 154 tests / 188 scenarios). */
  thesis: 'I build backend systems, and I prove they work.',
  /** Supporting line under the headline. */
  sub: 'Backend & systems engineer in Islamabad: APIs, real-time services, payments and reporting pipelines.',
  intro:
    'I build the systems that sit behind products: APIs, real-time services, payment flows and reporting pipelines. Then I test them until the numbers agree.',
  /** The owner will supply a vetted PDF; until then the CV button links to email. */
  cvUrl: null as string | null,
  email: 'saoudahmed02@gmail.com',
  linkedin: 'https://www.linkedin.com/in/saoud-ahmed-a92855277',
  siteUrl: 'https://saoud.sillylittletools.com',
  title: 'Saoud Ahmed | Backend & systems engineer',
  description:
    'Saoud Ahmed is a backend and systems engineer in Islamabad: APIs, real-time services, payments and reporting pipelines in Java, Node.js and Python.',
} as const;

export type ChapterId =
  | 'about'
  | 'experience'
  | 'projects'
  | 'skills'
  | 'arcade'
  | 'contact';

export const chapters: ReadonlyArray<{ id: ChapterId; label: string; blurb: string }> = [
  { id: 'about', label: 'About', blurb: 'Who and where from' },
  { id: 'experience', label: 'Experience', blurb: 'Three places, one thread' },
  { id: 'projects', label: 'Projects', blurb: 'Things I built' },
  { id: 'skills', label: 'Skills', blurb: 'What I plug into' },
  { id: 'arcade', label: 'Arcade', blurb: 'Five small games' },
  { id: 'contact', label: 'Contact', blurb: 'Say hello' },
];

export const about = {
  heading: 'A backend engineer who likes the machinery.',
  paragraphs: [
    'I work on the parts of software people never see: the services that route a payment, the pipeline that gathers a report, the migration that has to change nothing for the customer.',
    'I am based in Islamabad. I work mostly in Java and Node.js, and I read, debug and modernise unfamiliar code for a living.',
  ],
  education: {
    school: 'FAST National University of Computer & Emerging Sciences (FAST NUCES), Islamabad',
    degree: 'BS Software Engineering',
    // No enrolment/graduation dates on the site (user decision, 2026-12-02).
    note: 'Final-year project: AuTest, an LLM-assisted mobile app test generator (see Projects).',
  },
} as const;

export type Job = {
  org: string;
  role: string;
  place: string;
  from: string;
  to: string;
  summary: string;
  points: readonly string[];
};

/** Reverse-chronological. Switch details are deliberately generic (no carrier or system names). */
export const experience: readonly Job[] = [
  {
    org: 'Switch Communications',
    role: 'Backend Software Engineer',
    place: 'Islamabad',
    from: 'Jun 2026',
    to: 'Present',
    summary: 'Telecom value-added-service backends: the systems that charge, provision and report.',
    points: [
      'Maintain and extend MySQL-backed services in Java Spring Boot, Node.js and Python.',
      'Validated a carrier subscription-platform migration with 154 automated tests and 188 parity scenarios: 173 identical, 15 approved differences, 0 unexpected.',
      'Led reporting work: automated ad-spend and app-revenue reporting from Google Ads, Meta, TikTok and AdMob into one dashboard.',
      'Traced, documented and fixed production defects in legacy code I did not write.',
    ],
  },
  {
    org: 'Freelance',
    role: 'Full-Stack Software Engineer',
    place: 'Remote',
    from: 'Jun 2025',
    to: 'Jun 2026',
    summary: 'Products built end to end for clients and for myself.',
    points: [
      'Designed, built and deployed APIs, databases, payment flows and web front ends.',
      'Real-time features with Socket.IO and WebRTC; CI/CD with GitHub Actions on AWS.',
      'Projects include Belle, JustJobs, Holiday Upsell and FileConverter (below).',
    ],
  },
  {
    org: 'RubrixCode',
    role: 'Full-Stack Software Engineer',
    place: 'Islamabad',
    from: 'Jul 2024',
    to: 'May 2025',
    summary: 'First engineering role: client products on Node.js and Spring Boot.',
    points: [
      'Built REST APIs in Node.js (TypeScript, Express) and Spring Boot.',
      'Designed MongoDB and MySQL schemas; worked on aggregation pipelines and indexing.',
      'Code reviews and Agile delivery on client projects.',
    ],
  },
] as const;

export type Project = {
  slug: string;
  name: string;
  tagline: string;
  status?: string;
  problem: string;
  approach: string;
  stack: readonly string[];
  /** Existing earlier write-up on sillylittletools.com (not fact-checked on this site's behalf). */
  writeup?: string;
};

export const projects: readonly Project[] = [
  {
    slug: 'belle',
    name: 'Belle',
    tagline: 'Real-time dating platform backend',
    problem:
      'A matching and messaging product needs live chat, video, payments and notifications to behave as one service.',
    approach:
      'A 12-service backend behind an Apollo GraphQL gateway, with Socket.IO for live messaging and WebRTC for video; Stripe and Apple in-app purchases for billing; push notifications; a React admin panel.',
    stack: ['Node.js', 'TypeScript', 'GraphQL', 'Socket.IO', 'WebRTC', 'PostgreSQL', 'Prisma', 'Redis', 'AWS', 'Stripe'],
    writeup: 'https://sillylittletools.com/belle.html',
  },
  {
    slug: 'justjobs',
    name: 'JustJobs',
    tagline: 'Resume audit and job board',
    problem: 'Job seekers want to know what is wrong with a resume before a recruiter tells them.',
    approach:
      'Upload a resume and get an AI-assisted audit (GPT-4o-mini), plus a job board fed by a search API, admin and super-admin roles, a blog CMS, and consent and bot-protection built in.',
    stack: ['Next.js', 'Firebase Auth', 'MongoDB', 'Redis', 'OpenAI API', 'Nodemailer'],
    writeup: 'https://sillylittletools.com/just-jobs-resume-builder.html',
  },
  {
    slug: 'holiday-upsell',
    name: 'Holiday Upsell',
    tagline: 'Upsells for short-stay hosts',
    problem: 'Hosts, guests and vendors each need their own view of the same booking and the same payment.',
    approach:
      'A multi-app platform: guests choose extras, hosts approve them, vendors fulfil them, and payments split between parties with Stripe Connect.',
    stack: ['Laravel', 'PHP', 'React', 'PostgreSQL', 'Stripe Connect'],
    writeup: 'https://sillylittletools.com/holidayupsell.html',
  },
  {
    slug: 'fileconverter',
    name: 'FileConverter',
    tagline: 'Convert, share, expire',
    problem: 'People need quick file conversions without accounts, and shared links that clean up after themselves.',
    approach:
      'A multi-strategy conversion pipeline with GridFS storage, expiring share links, ZIP bundling and rate limiting.',
    stack: ['Next.js', 'MongoDB', 'GridFS', 'Firebase Auth'],
    writeup: 'https://sillylittletools.com/fileconverter.html',
  },
  {
    slug: 'autest',
    name: 'AuTest',
    tagline: 'Final-year project: LLM-assisted mobile testing',
    problem: 'Writing test cases for a mobile app is slow and mostly guesswork about what users complain about.',
    approach:
      'Scrapes Play Store reviews, classifies them with NLP, drives the app with an Appium crawler that maps its screens, and uses an LLM to draft test cases.',
    stack: ['FastAPI', 'React', 'Appium', 'Node.js', 'NLP'],
    writeup: 'https://sillylittletools.com/autest.html',
  },
  {
    slug: 'prismix',
    name: 'Prismix: Light Beam Puzzle',
    tagline: 'A puzzle game, solo, in my own studio',
    status: 'In development',
    problem: 'A calm puzzle game about bending light through prisms.',
    approach:
      'Designed as an Android game in Godot 4: roughly four acts of levels, with a rewarded-ads and in-app-purchase model planned for release.',
    stack: ['Godot 4', 'Android'],
  },
] as const;

export type SkillGroup = { label: string; items: readonly string[] };

export const skills: readonly SkillGroup[] = [
  { label: 'Languages', items: ['Java', 'TypeScript / JavaScript', 'Python', 'SQL', 'PHP'] },
  { label: 'Backend', items: ['Spring Boot', 'Node.js / Express', 'REST', 'GraphQL (Apollo)', 'Socket.IO', 'WebRTC'] },
  { label: 'Data', items: ['MySQL', 'PostgreSQL', 'MongoDB', 'Redis'] },
  { label: 'Cloud & delivery', items: ['AWS (EC2, S3)', 'Docker', 'GitHub Actions CI/CD', 'Linux'] },
  { label: 'Front end', items: ['React', 'Next.js', 'Tailwind CSS'] },
  { label: 'Practice', items: ['JUnit / Jest testing', 'Code review', 'Debugging legacy code', 'Stripe payments', 'LLM API integration'] },
] as const;

export const arcade = {
  heading: 'Five small games, because a roof needs something to do.',
  body: 'Pixel Fishing, Bug Catcher, Harvest Rush, River Dodge and Campfire Keeper. Best scores are kept on your device only.',
} as const;

export const contact = {
  heading: 'Connected.',
  body: 'Questions, ideas or opportunities: email is the fastest way to reach me.',
} as const;

/**
 * The owner's chosen line (updated wording). Urdu is the centrepiece; render with lang + dir
 * attributes and a Nastaliq / Naskh face. `roman` lets non-Urdu readers say it aloud.
 * Translations carry the MEANING (the owner asked for understandable, not literal, renderings):
 * keep going, because the road ends either at your goal or at the end of the road, so give it everything.
 */
export const quote = {
  ur: 'بھاگ، موت یا منزل کوئی تو آئے گی، اس لیے بھاگ۔',
  roman: 'Bhaag, maut ya manzil koi toh aayegi, isliye bhaag.',
  en: 'Keep running. One day you will reach either your goal or the end of the road, so don’t stop running.',
  ar: 'واصل الركض؛ فيومًا ما ستبلغ هدفك أو نهاية الطريق، فلا تتوقف عن الركض.',
  es: 'Sigue corriendo: algún día llegarás a tu meta o al final del camino, así que no dejes de correr.',
} as const;
