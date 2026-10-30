/**
 * Curriculum behind /education — one source of truth for the page.
 *
 * The page is data-driven on purpose: adding a module means adding one entry
 * here, and both the card grid and the jump navigation pick it up. Anchors
 * (`id`) are stable slugs rather than titles, so rewording a heading never
 * breaks an existing `#link` or a bookmark.
 */

export interface EducationModuleLink {
  href: string;
  label: string;
}

export interface EducationModule {
  /** Stable anchor shared by the card and the navigation. */
  id: string;
  /** Layer of the stack this module covers — the label above the title. */
  category: string;
  title: string;
  /** Short label for the contents navigation; falls back to `title`. */
  navLabel?: string;
  description: string;
  /** Concrete technologies and ideas the module covers, rendered as tags. */
  topics: string[];
  /** The one takeaway worth remembering, rendered in a highlighted block. */
  keyConcept: string;
  /** Marks a module that must be learned before the rest of the path makes sense. */
  critical?: boolean;
  /** Reference page outside the curriculum. */
  link?: EducationModuleLink;
}

export const EDUCATION_META = {
  eyebrow: 'Learning hub',
  title: 'AI Engineering Path',
  subtitle:
    'From Fullstack Developer to AI Solution Architect. My personal curriculum and system design notes.',
} as const;

export const EDUCATION_MODULES: EducationModule[] = [
  {
    id: 'foundation',
    category: 'Core Backend & Infrastructure',
    title: '1. The Foundation',
    navLabel: 'The Foundation',
    description:
      'Master the stack that powers AI applications. Scalable backends, databases, and security.',
    topics: [
      'Next.js App Router',
      'TypeScript',
      'Supabase (PostgreSQL)',
      'RLS (Row Level Security)',
      'API Design',
    ],
    keyConcept: 'Never let the frontend talk to the database directly. Use strict API boundaries.',
  },
  {
    id: 'ai-layer',
    category: 'LLM Integration',
    title: '2. The AI Layer',
    navLabel: 'The AI Layer',
    description:
      'Connecting the brain to the application. Prompt engineering, context management, and model routing.',
    topics: [
      'OpenRouter',
      'DeepSeek API',
      'Prompt Engineering',
      'RAG (Retrieval-Augmented Generation)',
      'Context Windows',
    ],
    keyConcept: 'LLMs are probabilistic translators, not database managers.',
  },
  {
    id: 'agentic-workflows',
    category: 'Agentic Architecture',
    title: '3. Agentic Workflows & Deterministic Code',
    navLabel: 'Agentic Workflows',
    description:
      'Building systems that actually work. How to combine AI flexibility with the rigid safety of traditional code.',
    topics: [
      'Tool Calling (Function Calling)',
      'Human-in-the-Loop (HITL)',
      'State Machines',
      'Unique DB Indexes',
    ],
    keyConcept:
      'The Golden Rule: LLM understands the intent, Deterministic Code executes the action. No LLM writes directly to the DB.',
    critical: true,
    link: { href: '/agentic', label: 'See /agentic' },
  },
  {
    id: 'interfaces-webhooks',
    category: 'Integrations & UX',
    title: '4. Interfaces & Webhooks',
    navLabel: 'Interfaces & Webhooks',
    description:
      'How the AI talks to the real world. Webhooks, Telegram bots, and premium UI.',
    topics: [
      'Webhooks',
      'Telegram Bot API',
      'ICS Calendar generation',
      'Shadow DOM (for widgets)',
      'Framer Motion',
    ],
    keyConcept:
      "The user shouldn't know they are talking to a machine until they realize how fast it is.",
  },
];
