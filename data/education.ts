/**
 * Curriculum behind /education — one source of truth for the page.
 *
 * The page is data-driven on purpose: adding a module means adding one entry
 * here, and the card grid, the lesson checkboxes and the jump navigation pick
 * it up. Lesson ids are stable slugs and double as completion keys in
 * localStorage (`mono_education_progress`), so they must not be renumbered or
 * renamed once the learner has started checking them off.
 */

export interface EducationResource {
  /** Short type shown before the title: Docs, Article, API, Page. */
  kind: string;
  title: string;
  href: string;
  /** External links open in a new tab; internal ones go through next/link. */
  external?: boolean;
}

export interface EducationLesson {
  /** Stable id persisted in localStorage as the completion flag. */
  id: string;
  title: string;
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
  /** Checkable lessons; the sum of all lessons is the course progress. */
  lessons: EducationLesson[];
  /** The one takeaway worth remembering, rendered in a highlighted block. */
  keyConcept: string;
  /** Marks a module that must be learned before the rest of the path makes sense. */
  critical?: boolean;
  /** Optional CSS diagram rendered inside the card. */
  diagram?: 'deterministic-request-flow';
  /** Reference links shown in the card footer. */
  resources: EducationResource[];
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
    lessons: [
      { id: 'api-boundaries', title: '1.1 API Boundaries' },
      { id: 'rls-db-security', title: '1.2 RLS & Database Security' },
    ],
    keyConcept: 'Never let the frontend talk to the database directly. Use strict API boundaries.',
    resources: [
      { kind: 'Docs', title: 'Supabase', href: 'https://supabase.com/docs', external: true },
      { kind: 'Docs', title: 'Next.js App Router', href: 'https://nextjs.org/docs/app', external: true },
    ],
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
    lessons: [
      { id: 'prompt-engineering', title: '2.1 Prompt Engineering' },
      { id: 'rag-implementation', title: '2.2 RAG Implementation' },
    ],
    keyConcept: 'LLMs are probabilistic translators, not database managers.',
    resources: [
      { kind: 'API', title: 'OpenRouter', href: 'https://openrouter.ai/docs', external: true },
      {
        kind: 'Article',
        title: 'RAG',
        href: 'https://www.pinecone.io/learn/retrieval-augmented-generation/',
        external: true,
      },
    ],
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
    lessons: [
      { id: 'llm-tool-calling', title: '3.1 LLM Tool Calling' },
      { id: 'hitl-guardrails', title: '3.2 Deterministic Guardrails (HITL)' },
      { id: 'golden-rule', title: '3.3 The Golden Rule: No LLM writes to DB' },
    ],
    keyConcept:
      'The Golden Rule: LLM understands the intent, Deterministic Code executes the action. No LLM writes directly to the DB.',
    critical: true,
    diagram: 'deterministic-request-flow',
    resources: [
      {
        kind: 'Docs',
        title: 'OpenAI function calling',
        href: 'https://platform.openai.com/docs/guides/function-calling',
        external: true,
      },
      { kind: 'Page', title: 'Agentic architecture', href: '/ai-agents/clinics-hotels' },
    ],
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
    lessons: [
      { id: 'webhooks-ics', title: '4.1 Webhooks & ICS' },
      { id: 'shadow-dom-ui', title: '4.2 Shadow DOM UI' },
    ],
    keyConcept:
      "The user shouldn't know they are talking to a machine until they realize how fast it is.",
    resources: [
      {
        kind: 'Docs',
        title: 'Telegram Bot API',
        href: 'https://core.telegram.org/bots/api',
        external: true,
      },
      {
        kind: 'Article',
        title: 'Shadow DOM',
        href: 'https://developer.mozilla.org/en-US/docs/Web/API/Web_components/Using_shadow_DOM',
        external: true,
      },
    ],
  },
];
