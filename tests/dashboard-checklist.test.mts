// Чек-лист «Начало работы» на вкладке «Обзор».
//
// Проверяем не разметку, а модель прогресса: шаги выводятся из данных аккаунта,
// а не из самоотчётных флагов. Это важно, потому что чек-лист исчезает только
// когда виджет реально работает, и он не должен ни врать, ни застревать.
import {
  gettingStartedDone,
  gettingStartedSteps,
  type OnboardingState,
} from '../lib/accounts/types.ts';

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

function onboarding(partial: Partial<OnboardingState> = {}): OnboardingState {
  return { clinicName: false, knowledge: false, snippet: false, ...partial };
}

function account(input: {
  clinicName?: string;
  knowledge?: string;
  onboarding?: OnboardingState;
}) {
  return {
    clinicName: input.clinicName ?? '',
    knowledge: input.knowledge ?? '',
    onboarding: input.onboarding ?? onboarding(),
  };
}

const usage = (used: number) => ({ used });
const doneOf = (steps: ReturnType<typeof gettingStartedSteps>, id: string) =>
  steps.find((step) => step.id === id)?.done;

/* ----------------------------- порядок шагов ----------------------------- */

const fresh = gettingStartedSteps(account({}), usage(0));
check(
  'step order is stable for the dictionary',
  fresh.map((step) => step.id).join(',') === 'clinicName,knowledge,snippet,firstDialog',
  fresh.map((step) => step.id).join(','),
);
check('checklist has four steps', fresh.length === 4, String(fresh.length));
check('fresh account has nothing done', fresh.every((step) => !step.done));
check('fresh account keeps the checklist open', !gettingStartedDone(fresh));

/* ---------------------- шаги выводятся из данных ------------------------ */

const nameFromText = gettingStartedSteps(
  account({ clinicName: 'Barbershop 21', onboarding: onboarding({ clinicName: false }) }),
  usage(0),
);
check('company name is derived from the field', doneOf(nameFromText, 'clinicName') === true);

const knowledgeFromText = gettingStartedSteps(
  account({ knowledge: 'Стрижка — 40 GEL', onboarding: onboarding({ knowledge: false }) }),
  usage(0),
);
check('knowledge is derived from the text, not the flag', doneOf(knowledgeFromText, 'knowledge') === true);

const staleKnowledgeFlag = gettingStartedSteps(
  account({ knowledge: '   ', onboarding: onboarding({ knowledge: true }) }),
  usage(0),
);
check(
  'stale knowledge flag with empty text does not close the step',
  doneOf(staleKnowledgeFlag, 'knowledge') === false,
);

/* ------------------------------ скрипт и диалог -------------------------- */

const snippetFlag = gettingStartedSteps(account({ onboarding: onboarding({ snippet: true }) }), usage(0));
check('snippet step follows onboarding.snippet', doneOf(snippetFlag, 'snippet') === true);

const noSnippet = gettingStartedSteps(account({}), usage(0));
check('snippet step is open until the flag is set', doneOf(noSnippet, 'snippet') === false);

const noDialogs = gettingStartedSteps(account({}), usage(0));
check('first dialog is open with zero dialogs', doneOf(noDialogs, 'firstDialog') === false);

const oneDialog = gettingStartedSteps(account({}), usage(1));
check('first dialog closes after the first dialog', doneOf(oneDialog, 'firstDialog') === true);

/* ------------------------------ полный прогресс -------------------------- */

const complete = gettingStartedSteps(
  account({
    clinicName: 'Barbershop 21',
    knowledge: 'Стрижка — 40 GEL',
    onboarding: onboarding({ clinicName: true, knowledge: true, snippet: true }),
  }),
  usage(3),
);
check('complete account closes every step', complete.every((step) => step.done));
check('complete account hides the checklist', gettingStartedDone(complete));

// Демо-аккаунт: все флаги в фикстуре выставлены, диалоги посеяны заранее.
const demo = gettingStartedSteps(
  account({
    clinicName: 'Dental House Tbilisi',
    knowledge: 'Demo knowledge',
    onboarding: onboarding({ clinicName: true, knowledge: true, snippet: true }),
  }),
  usage(18),
);
check('demo account does not show the checklist', gettingStartedDone(demo));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
