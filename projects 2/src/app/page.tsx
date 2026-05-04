"use client";

import { memo, useMemo, useState, useCallback, useEffect, type ReactNode } from "react";
import Image from "next/image";

// =====================
// 1. TYPES
// =====================

interface StepType {
  active: string;
  passive: string;
  prompt6: string;
}

interface Band65Task {
  prompt: string;
  task: string;
  answer: string;
}

interface FillTask {
  type: "fill";
  sentence: string;
  answer: string;
}

interface CombineTask {
  type?: "combine";
  prompt: string;
  parts: string[];
  answer: string;
}

interface ChoiceTask {
  type: "choice";
  prompt: string;
  parts: string[];
  options: string[];
  answer: string;
}

interface CorrectionTask {
  type: "correction";
  prompt: string;
  sentence: string;
  answer: string;
}

type CohesionTask = FillTask | CombineTask | ChoiceTask | CorrectionTask;

interface P2Band55Data {
  text: [number, string][];
  answers: string[];
}

interface ProcessData {
  title: string;
  task: string;
  image: string;
  steps: StepType[];
  band65: Band65Task[];
  p2Band55: P2Band55Data;
  p2Band6: CohesionTask[];
  p2Band65: CohesionTask[];
}

interface PracticeState {
  p1Answers: Record<number, string>;
  p1Feedback: Record<number, boolean>;
  p1ReflectionAnswers: Record<string, boolean>;
  p1ReflectionFeedback: Record<string, boolean> | null;
  p1ReflectionChecked: boolean;
  p2ParagraphAnswers: string[];
  p2ParagraphFeedback: boolean[];
  p2CohesionAnswers: Record<number, string>;
  p2CohesionFeedback: Record<number, boolean>;
  p2LinkerJudgementAnswers: Record<string, boolean>;
  p2LinkerJudgementFeedback: Record<string, boolean> | null;
  p2LinkerJudgementChecked: boolean;
  p2LinkerJudgementHint: string | null;
  p3Writing: string;
  p3Submitted: boolean;
  p3Reflection: string[];
}

interface HintState {
  index: number | null;
  text: string;
}

interface ScoreEntry {
  p1: boolean;
  p2: boolean;
  p3: boolean;
}

// =====================
// 2. HELPERS
// =====================

const useLocalStorage = (key: string, initialValue: Record<string, ScoreEntry>) => {
  const [storedValue, setStoredValue] = useState<Record<string, ScoreEntry>>(() => {
    if (typeof window === "undefined") return initialValue;
    try {
      const item = window.localStorage.getItem(key);
      return item ? JSON.parse(item) : initialValue;
    } catch (error) {
      console.error(`LocalStorage error for key ${key}:`, error);
      return initialValue;
    }
  });

  const setValue = useCallback(
    (valueOrUpdater: Record<string, ScoreEntry> | ((prev: Record<string, ScoreEntry>) => Record<string, ScoreEntry>)) => {
      try {
        setStoredValue((prev) => {
          const value = typeof valueOrUpdater === "function" ? valueOrUpdater(prev) : valueOrUpdater;
          if (typeof window !== "undefined") {
            window.localStorage.setItem(key, JSON.stringify(value));
          }
          return value;
        });
      } catch (error) {
        console.error("Failed to save to LocalStorage:", error);
      }
    },
    [key]
  );

  return [storedValue, setValue] as const;
};

const normalize = (text: string): string =>
  String(text || "")
    .toLowerCase()
    .replace(/[.,!?;:]/g, "")
    .replace(/[\-–]/g, "")
    .replace(/'/g, "")
    .replace(/\s+/g, " ")
    .trim();

const fuzzyMatch = (user: string, expected: string, tolerance = 0.88): boolean => {
  const userNorm = normalize(user);
  const expectedNorm = normalize(expected);
  if (!userNorm || !expectedNorm) return false;
  if (userNorm === expectedNorm) return true;

  const userWords = userNorm.split(" ");
  const expectedWords = expectedNorm.split(" ");
  const matchedWords = expectedWords.filter((word: string) => userWords.includes(word)).length;
  return matchedWords / expectedWords.length >= tolerance;
};

const isAnswerCorrect = (user: string, expected: string, level: string): boolean => {
  if (level === "band65") return fuzzyMatch(user, expected, 0.82);
  return normalize(user) === normalize(expected);
};

const initialPracticeState: PracticeState = {
  p1Answers: {},
  p1Feedback: {},
  p1ReflectionAnswers: {},
  p1ReflectionFeedback: null,
  p1ReflectionChecked: false,
  p2ParagraphAnswers: Array(10).fill(""),
  p2ParagraphFeedback: [],
  p2CohesionAnswers: {},
  p2CohesionFeedback: {},
  p2LinkerJudgementAnswers: {},
  p2LinkerJudgementFeedback: null,
  p2LinkerJudgementChecked: false,
  p2LinkerJudgementHint: null,
  p3Writing: "",
  p3Submitted: false,
  p3Reflection: ["", "", ""],
};

const fixP2Band55Data = (rawData: Record<string, ProcessData>): Record<string, ProcessData> => {
  const copy: Record<string, ProcessData> = JSON.parse(JSON.stringify(rawData));
  Object.keys(copy).forEach((key: string) => {
    const item = copy[key];
    if (!item.p2Band55) return;
    const blankIndexes = item.p2Band55.text.map((chunk: [number, string]) => chunk[0]);
    item.p2Band55.answers = item.p2Band55.answers.slice(0, blankIndexes.length);
  });
  return copy;
};

// =====================
// 3. DATA
// =====================

const shuffleArray = <T,>(array: T[]): T[] => {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const sentenceUpgradeReflectionOptions = [
  {
    id: "relativeClause",
    text: 'Use a relative clause, such as "which..." or "where...".',
    correct: true,
  },
  {
    id: "purposePhrase",
    text: 'Use a purpose phrase, such as "in order to...".',
    correct: true,
  },
  {
    id: "participleResult",
    text: 'Use ", doing sth" to show the result of an action.',
    correct: true,
  },
  {
    id: "diagramDetails",
    text: "Add useful diagram details, such as tools, machines, materials, locations or final examples.",
    correct: true,
  },
  {
    id: "preciseWords",
    text: "Replace basic words with more precise words.",
    correct: true,
  },
  {
    id: "personalOpinions",
    text: "Add personal opinions about whether the process is good or bad.",
    correct: false,
  },
  {
    id: "inventSteps",
    text: "Invent extra steps that are not shown in the diagram.",
    correct: false,
  },
  {
    id: "complicatedWords",
    text: "Use complicated words even if they do not fit the diagram.",
    correct: false,
  },
];

const band55PassiveCorrectionTasks: Record<string, Array<{ prompt: string; answer: string; instruction: string }>> = {
  bamboo: [
    {
      prompt: "Bamboo plants planted in spring.",
      answer: "Bamboo plants are planted in spring.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "Bamboo plants are harvest in autumn.",
      answer: "Bamboo plants are harvested in autumn.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "The strips is crushed to make liquid pulp.",
      answer: "The strips are crushed to make liquid pulp.",
      instruction: "Correct the passive sentence.",
    },
  ],

  sugar: [
    {
      prompt: "Sugar canes are grow for 12-18 months.",
      answer: "Sugar canes are grown for 12-18 months.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "The sugar canes harvested by workers or machines.",
      answer: "The sugar canes are harvested by workers or machines.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "Sugar crystals is separated from the syrup by a centrifuge.",
      answer: "Sugar crystals are separated from the syrup by a centrifuge.",
      instruction: "Correct the passive sentence.",
    },
  ],

  noodles: [
    {
      prompt: "Flour transported from storage silos by truck.",
      answer: "Flour is transported from storage silos by truck.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "The dough sheets is cut into strips.",
      answer: "The dough sheets are cut into strips.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "The noodle discs are cook in oil and dried.",
      answer: "The noodle discs are cooked in oil and dried.",
      instruction: "Correct the passive sentence.",
    },
  ],

  recycling: [
    {
      prompt: "Plastic pellets is produced.",
      answer: "Plastic pellets are produced.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "Plastic bottles are collect and transported by truck.",
      answer: "Plastic bottles are collected and transported by truck.",
      instruction: "Correct the passive sentence.",
    },
    {
      prompt: "End products produced.",
      answer: "End products are produced.",
      instruction: "Correct the passive sentence.",
    },
  ],
};

const band6ProcessCorrectionTasks: Record<string, Array<{ prompt: string; answer: string; instruction: string }>> = {
  bamboo: [
    {
      prompt: "Bamboo plants are harvest in autumn.",
      answer: "Bamboo plants are harvested in autumn.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "The strips is crushed to make liquid pulp.",
      answer: "The strips are crushed to make liquid pulp.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "Water and amine oxide are added soften the fibres.",
      answer: "Water and amine oxide are added to soften the fibres.",
      instruction: "Correct the process sentence.",
    },
  ],

  sugar: [
    {
      prompt: "Sugar canes are grow for 12-18 months.",
      answer: "Sugar canes are grown for 12-18 months.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "The juice are purified by a limestone filter.",
      answer: "The juice is purified by a limestone filter.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "The sugar is dried and cooling by a machine.",
      answer: "The sugar is dried and cooled by a machine.",
      instruction: "Correct the process sentence.",
    },
  ],

  noodles: [
    {
      prompt: "Flour is transported from storage silos by a truck.",
      answer: "Flour is transported from storage silos by truck.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "Flour is mixed water and oil in a mixer.",
      answer: "Flour is mixed with water and oil in a mixer.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "The noodle discs are cook in oil and dried.",
      answer: "The noodle discs are cooked in oil and dried.",
      instruction: "Correct the process sentence.",
    },
  ],

  recycling: [
    {
      prompt: "Plastic pellets is produced.",
      answer: "Plastic pellets are produced.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "Plastic bottles are collect and transported by truck.",
      answer: "Plastic bottles are collected and transported by truck.",
      instruction: "Correct the process sentence.",
    },
    {
      prompt: "The pieces are washed remove dirt.",
      answer: "The pieces are washed to remove dirt.",
      instruction: "Correct the process sentence.",
    },
  ],
};

const band55LinkerJudgementTasks: Record<string, Array<{ id: string; statement: string; answer: boolean; hint: string }>> = {
  bamboo: [
    {
      id: "bambooThenMiddle",
      statement: "The fibres are then spun to make yarn.",
      answer: true,
      hint: "'Then' can be used in the middle of a passive sentence, usually after the be-verb.",
    },
    {
      id: "bambooAfterThat",
      statement: "After, bamboo plants are cut into strips.",
      answer: false,
      hint: "Use 'After that,' to connect the next step. Do not use 'After,' alone here.",
    },
    {
      id: "bambooFollowingStage",
      statement: "The following stage is to crush the strips.",
      answer: true,
      hint: "After 'is to', use the base form of a verb, such as 'crush'.",
    },
  ],

  sugar: [
    {
      id: "sugarThenBeginning",
      statement: "Then, the sugar canes are harvested.",
      answer: true,
      hint: "'Then' can be used at the beginning of a sentence to show the next step.",
    },
    {
      id: "sugarInNextStage",
      statement: "In the next stage, the juice is turned into syrup.",
      answer: true,
      hint: "After 'In the next stage,', use a complete sentence.",
    },
    {
      id: "sugarIsToWrongForm",
      statement: "The following stage is to separated sugar crystals.",
      answer: false,
      hint: "After 'is to', use the base verb. Use 'separate', not 'separated'.",
    },
  ],

  noodles: [
    {
      id: "noodlesThenBothPositions",
      statement: "Then, the dough is pressed into sheets.",
      answer: true,
      hint: "'Then' can be placed at the beginning of a sentence.",
    },
    {
      id: "noodlesAfterThatComplete",
      statement: "After that, the dough sheets are cut into strips.",
      answer: true,
      hint: "'After that,' is a complete linker for moving to the next step.",
    },
    {
      id: "noodlesInNextStageWrong",
      statement: "In the next stage is to make the dough strips into noodle discs.",
      answer: false,
      hint: "Do not mix 'In the next stage, ...' and 'The next stage is to...'.",
    },
  ],

  recycling: [
    {
      id: "recyclingNextStageComplete",
      statement: "In the next stage, plastic pellets are produced.",
      answer: true,
      hint: "'In the next stage,' should be followed by a complete sentence.",
    },
    {
      id: "recyclingNextStageIsTo",
      statement: "The next stage is to heat the pellets.",
      answer: true,
      hint: "'The next stage is to + base verb' is correct.",
    },
    {
      id: "recyclingAfterWrong",
      statement: "After, the plastic bottles are compressed into blocks.",
      answer: false,
      hint: "Use 'After that,' instead of 'After,' when linking to the next step.",
    },
  ],
};

const rawProcessData: Record<string, ProcessData> = {
  bamboo: {
    title: "Bamboo Fabric",
    task: "The diagram below shows how fabric is manufactured from bamboo.",
    image: "https://i0.wp.com/ieltspracticeonline.com/wp-content/uploads/2025/07/Writing-Task-1-BHow-fabric-is-manufactured-from-bamboo.png",
    steps: [
      { active: "People plant bamboo plants in spring.", passive: "Bamboo plants are planted in spring.", prompt6: "bamboo plants / plant / spring" },
      { active: "People harvest bamboo plants in autumn.", passive: "Bamboo plants are harvested in autumn.", prompt6: "bamboo plants / harvest / autumn" },
      { active: "A machine cuts bamboo plants into strips.", passive: "Bamboo plants are cut into strips.", prompt6: "bamboo plants / cut / strips" },
      { active: "A machine crushes the strips to make liquid pulp.", passive: "The strips are crushed to make liquid pulp.", prompt6: "strips / crush / liquid pulp" },
      { active: "A filter separates long fibres from the liquid.", passive: "Long fibres are separated from the liquid by a filter.", prompt6: "long fibres / separate / liquid / filter" },
      { active: "People add water and amine oxide to soften the fibres.", passive: "Water and amine oxide are added to soften the fibres.", prompt6: "water and amine oxide / add / soften fibres" },
      { active: "People spin fibres to make yarn.", passive: "Fibres are spun to make yarn.", prompt6: "fibres / spin / yarn" },
      { active: "People weave yarn to make fabric.", passive: "Yarn is woven to make fabric.", prompt6: "yarn / weave / fabric" },
      { active: "People use fabric to make clothes.", passive: "Fabric is used to make clothes.", prompt6: "fabric / use / clothes" },
    ],
    band65: [
      { prompt: "Bamboo plants are planted in spring.", task: "Replace 'planted' with a more formal verb.", answer: "Bamboo plants are cultivated in spring." },
      { prompt: "Bamboo is harvested in autumn.", task: "Add how the harvesting is shown in the diagram.", answer: "Bamboo is harvested manually in autumn." },
      { prompt: "Bamboo is cut into strips.", task: "Add an adverb to show machine processing and describe the strips as narrow.", answer: "Bamboo is mechanically cut into narrow strips." },
      { prompt: "The strips are crushed.", task: "Use ', doing sth' to show the result of the action.", answer: "The strips are crushed, producing liquid pulp." },
      { prompt: "The liquid pulp passes through a filter.", task: "Use a which-clause to explain the function of the filter.", answer: "The liquid pulp passes through a filter, which extracts long fibres from the remaining liquid." },
      { prompt: "Fabric is made into clothes.", task: "Use 'finished fabric' and add examples from the diagram.", answer: "The finished fabric is made into clothing items such as T-shirts and socks." },
    ],
    p2Band55: {
      text: [
        [0, ", bamboo plants are planted in spring. Bamboo plants are "],
        [1, " harvested in autumn. "],
        [2, " that, bamboo plants are cut into strips. "],
        [3, " is to crush the strips to make liquid pulp. "],
        [4, ", long fibres are separated from the liquid by a filter. In the "],
        [5, " stage, water and amine oxide are added to soften the fibres. The fibres are "],
        [6, " spun to make yarn. "],
        [7, ", yarn is woven to make fabric."],
      ],
      answers: ["First", "then", "After", "The following stage", "Next", "next", "then", "Finally"],
    },
    p2Band6: [
      { type: "fill", sentence: "In the i______ stage, bamboo plants are planted in spring.", answer: "initial" },
      { type: "fill", sentence: "Bamboo plants are t______ harvested in autumn.", answer: "then" },
      { type: "fill", sentence: "A______ that, bamboo plants are cut into strips.", answer: "After" },
      { type: "fill", sentence: "The f______ stage is to crush the strips to make liquid pulp.", answer: "following" },
      { type: "fill", sentence: "A__________, long fibres are separated from the liquid by a filter.", answer: "Afterwards" },
      { type: "fill", sentence: "S__________, water and amine oxide are added to soften the fibres.", answer: "Subsequently" },
      {
        type: "choice",
        prompt: "Which pronoun should replace 'Bamboo plants'?",
        parts: ["Bamboo plants are planted in spring.", "Bamboo plants are harvested in autumn."],
        options: ["it", "they", "them"],
        answer: "they",
      },
      {
        type: "choice",
        prompt: "Can these two steps be combined using 'after being done'?",
        parts: ["The strips are crushed to make liquid pulp.", "Long fibres are separated from the liquid by a filter."],
        options: ["Yes, because the subject is the same.", "No, because the subject changes from strips to long fibres."],
        answer: "No, because the subject changes from strips to long fibres.",
      },
      {
        type: "combine",
        prompt: "Combine using and then. Use a pronoun to avoid repetition.",
        parts: ["Bamboo plants are harvested in autumn.", "Bamboo plants are cut into strips."],
        answer: "Bamboo plants are harvested in autumn, and then they are cut into strips.",
      },
      {
        type: "combine",
        prompt: "Combine using before doing.",
        parts: ["The fibres are softened.", "The fibres are spun to make yarn."],
        answer: "The fibres are softened before being spun to make yarn.",
      },
      {
        type: "combine",
        prompt: "Combine using after doing.",
        parts: ["Yarn is woven into fabric.", "The fabric is used to make clothes."],
        answer: "The fabric is used to make clothes after being woven from yarn.",
      },
    ],
    p2Band65: [
      { type: "correction", prompt: "Correct the 'Once ... has/have been done' error.", sentence: "Once the strips have crushed into liquid pulp, the pulp passes through a filter.", answer: "Once the strips have been crushed into liquid pulp, the pulp passes through a filter." },
      { type: "correction", prompt: "Correct the cohesive device error.", sentence: "The fibres are softened with water and amine oxide, which they are spun into yarn.", answer: "The fibres are softened with water and amine oxide, after which they are spun into yarn." },
      { type: "correction", prompt: "Correct the singular/plural reference error.", sentence: "Fibres are spun into yarn, which are then woven into bamboo fabric.", answer: "Fibres are spun into yarn, which is then woven into bamboo fabric." },
      { type: "correction", prompt: "Correct the 'followed by' structure.", sentence: "The softened fibres are spun into yarn, followed by the yarn is woven into fabric.", answer: "The softened fibres are spun into yarn, followed by the weaving of this yarn into fabric." },
      { prompt: "Use 'Once ... has/have been done, ...' to connect two steps.", parts: ["Bamboo is harvested manually in autumn.", "It is mechanically cut into narrow strips."], answer: "Once the bamboo has been harvested manually in autumn, it is mechanically cut into narrow strips." },
      { prompt: "Combine using 'before being done'.", parts: ["The fibres are softened.", "They are spun into yarn."], answer: "The fibres are softened before being spun into yarn." },
      { prompt: "Combine using 'after which'.", parts: ["Bamboo is mechanically cut into narrow strips.", "The strips are crushed into liquid pulp."], answer: "Bamboo is mechanically cut into narrow strips, after which the strips are crushed into liquid pulp." },
      { prompt: "Combine using 'which are then done'.", parts: ["Long fibres are extracted by a filter.", "They are softened with water and amine oxide."], answer: "Long fibres are extracted by a filter, which are then softened with water and amine oxide." },
      { prompt: "Combine using 'followed by + noun phrase'.", parts: ["Bamboo plants are cultivated in spring.", "The manual harvesting of bamboo in autumn."], answer: "Bamboo plants are cultivated in spring, followed by the manual harvesting of bamboo in autumn." },
    ],
  },

  sugar: {
    title: "Sugar Canes",
    task: "The diagram below shows how sugar is produced from sugar canes.",
    image: "https://daxue-oss.koocdn.com/upload/ti/sardine/2521000-2522000/2521817/3395c3236ee34b9089e15f2ce4dfc9a9.png",
    steps: [
      { active: "Farmers grow sugar canes for 12-18 months.", passive: "Sugar canes are grown for 12-18 months.", prompt6: "sugar canes / grow / 12-18 months" },
      { active: "Workers or machines harvest the sugar canes.", passive: "The sugar canes are harvested by workers or machines.", prompt6: "sugar canes / harvest / workers or machines" },
      { active: "Machines crush the sugar canes to make juice.", passive: "The sugar canes are crushed to make juice.", prompt6: "sugar canes / crush / juice" },
      { active: "A limestone filter purifies the juice.", passive: "The juice is purified by a limestone filter.", prompt6: "juice / purify / limestone filter" },
      { active: "An evaporator turns the juice into syrup.", passive: "The juice is turned into syrup by an evaporator.", prompt6: "juice / turn / syrup / evaporator" },
      { active: "A centrifuge separates sugar crystals from the syrup.", passive: "Sugar crystals are separated from the syrup by a centrifuge.", prompt6: "sugar crystals / separate / syrup / centrifuge" },
      { active: "A machine dries and cools the sugar.", passive: "The sugar is dried and cooled by a machine.", prompt6: "sugar / dry and cool / machine" },
    ],
    band65: [
      { prompt: "Sugar canes are grown for 12-18 months.", task: "Replace 'grown' with a more formal verb.", answer: "Sugar canes are cultivated for 12-18 months." },
      { prompt: "Sugar canes are harvested by workers or machines.", task: "Use 'either...or...' and add the adverbs 'manually' and 'mechanically'.", answer: "Sugar canes are harvested either manually by workers or mechanically by machines." },
      { prompt: "The sugar canes are crushed.", task: "Use ', doing sth' to show the result of the action.", answer: "The sugar canes are crushed, producing juice." },
      { prompt: "The juice passes through a limestone filter.", task: "Use 'in order to' to explain the purpose of filtering.", answer: "The juice passes through a limestone filter in order to remove impurities." },
      { prompt: "The syrup is placed in a centrifuge.", task: "Use a which-clause to explain the function of the centrifuge.", answer: "The syrup is placed in a centrifuge, which separates sugar crystals from the remaining liquid." },
      { prompt: "The sugar is dried and cooled.", task: "Add the detail about where this happens.", answer: "The sugar is dried and cooled in a large container." },
    ],
    p2Band55: {
      text: [
        [0, ", sugar canes are grown for 12-18 months. The sugar canes are "],
        [1, " harvested by workers or machines. "],
        [2, " that, the sugar canes are crushed to make juice. "],
        [3, ", the juice is purified by a limestone filter. In the "],
        [4, " stage, the juice is turned into syrup by an evaporator. "],
        [5, " is to separate sugar crystals from the syrup by a centrifuge. "],
        [6, ", the sugar is dried and cooled by a machine."],
      ],
      answers: ["First", "then", "After", "Next", "next", "The following stage", "Finally"],
    },
    p2Band6: [
      { type: "fill", sentence: "In the i______ stage, sugar canes are grown for 12-18 months.", answer: "initial" },
      { type: "fill", sentence: "The sugar canes are t______ harvested by workers or machines.", answer: "then" },
      { type: "fill", sentence: "A______ that, the sugar canes are crushed to make juice.", answer: "After" },
      { type: "fill", sentence: "A__________, the juice is purified by a limestone filter.", answer: "Afterwards" },
      { type: "fill", sentence: "In the n______ stage, the juice is turned into syrup by an evaporator.", answer: "next" },
      { type: "fill", sentence: "The f______ stage is to separate sugar crystals from the syrup by a centrifuge.", answer: "following" },
      {
        type: "choice",
        prompt: "Which pronoun should replace 'Sugar canes'?",
        parts: ["Sugar canes are grown for 12-18 months.", "Sugar canes are harvested by workers or machines."],
        options: ["it", "they", "them"],
        answer: "they",
      },
      {
        type: "choice",
        prompt: "Complete the sentence with 'before' or 'after'. Do not change the sentence order.",
        parts: ["Sugar canes are grown for 12-18 months _____ being harvested by workers or machines."],
        options: ["before", "after"],
        answer: "before",
      },
      {
        type: "combine",
        prompt: "Combine using and then. Use a pronoun to avoid repetition.",
        parts: ["Sugar canes are harvested by workers or machines.", "Sugar canes are crushed to make juice."],
        answer: "Sugar canes are harvested by workers or machines, and then they are crushed to make juice.",
      },
      {
        type: "combine",
        prompt: "Combine using before doing.",
        parts: ["The juice is purified by a limestone filter.", "The juice is turned into syrup by an evaporator."],
        answer: "The juice is purified by a limestone filter before being turned into syrup by an evaporator.",
      },
      {
        type: "combine",
        prompt: "Combine using after doing.",
        parts: ["Sugar crystals are separated from the syrup by a centrifuge.", "Sugar crystals are dried and cooled by a machine."],
        answer: "Sugar crystals are dried and cooled by a machine after being separated from the syrup by a centrifuge.",
      },
    ],
    p2Band65: [
      { type: "correction", prompt: "Correct the 'Once ... has/have been done' error.", sentence: "Once the sugar canes has been harvested, they are crushed to produce juice.", answer: "Once the sugar canes have been harvested, they are crushed to produce juice." },
      { type: "correction", prompt: "Correct the singular/plural reference error.", sentence: "The juice is turned into syrup, which are then placed in a centrifuge.", answer: "The juice is turned into syrup, which is then placed in a centrifuge." },
      { type: "correction", prompt: "Correct the 'followed by' structure.", sentence: "The juice is turned into syrup, followed by sugar crystals are separated in a centrifuge.", answer: "The juice is turned into syrup, followed by the separation of sugar crystals in a centrifuge." },
      { type: "correction", prompt: "Correct the 'after which' clause.", sentence: "The syrup is placed in a centrifuge, after which are separated sugar crystals.", answer: "The syrup is placed in a centrifuge, after which sugar crystals are separated." },
      { prompt: "Use 'Once ... has/have been done, ...' to connect two steps.", parts: ["The sugar canes are grown for 12-18 months.", "They are harvested by workers or machines."], answer: "Once the sugar canes have been grown for 12-18 months, they are harvested by workers or machines." },
      { prompt: "Combine using 'before being done'.", parts: ["The juice is purified by a limestone filter.", "It is turned into syrup by an evaporator."], answer: "The juice is purified by a limestone filter before being turned into syrup by an evaporator." },
      { prompt: "Combine using 'after which'.", parts: ["The sugar canes are crushed to produce juice.", "The juice passes through a limestone filter."], answer: "The sugar canes are crushed to produce juice, after which the juice passes through a limestone filter." },
      { prompt: "Combine using 'which are then done'.", parts: ["Sugar crystals are separated from the syrup by a centrifuge.", "The crystals are dried and cooled."], answer: "Sugar crystals are separated from the syrup by a centrifuge, which are then dried and cooled." },
      { prompt: "Combine using 'followed by + noun phrase'.", parts: ["Sugar canes are harvested by workers or machines.", "The crushing of the sugar canes to produce juice."], answer: "Sugar canes are harvested by workers or machines, followed by the crushing of the sugar canes to produce juice." },
    ],
  },

  noodles: {
    title: "Instant Noodles",
    task: "The diagram below shows the manufacturing process for instant noodles.",
    image: "https://daxue-oss.koocdn.com/upload/ti/sardine/2493000-2494000/2493115/259d8b9f612e40819d37e0fb928b572f.png",
    steps: [
      { active: "A truck transports flour from storage silos.", passive: "Flour is transported from storage silos by truck.", prompt6: "flour / transport / storage silos / truck" },
      { active: "Workers mix flour with water and oil in a mixer.", passive: "Flour is mixed with water and oil in a mixer.", prompt6: "flour / mix / water and oil / mixer" },
      { active: "Rollers press the dough into sheets.", passive: "The dough is pressed into sheets by rollers.", prompt6: "dough / press / sheets / rollers" },
      { active: "Machines cut the dough sheets into strips.", passive: "The dough sheets are cut into strips.", prompt6: "dough sheets / cut / strips" },
      { active: "Machines make the dough strips into noodle discs.", passive: "The dough strips are made into noodle discs.", prompt6: "dough strips / make / noodle discs" },
      { active: "Machines cook the noodle discs in oil and dry them.", passive: "The noodle discs are cooked in oil and then dried.", prompt6: "noodle discs / cook / oil / dry" },
      { active: "Machines put noodle discs, vegetables and spices into cups.", passive: "The noodle discs, vegetables and spices are put into cups.", prompt6: "noodle discs vegetables spices / put / cups" },
      { active: "Machines label and seal the cups.", passive: "The cups are labelled and sealed.", prompt6: "cups / label and seal" },
    ],
    band65: [
      { prompt: "Flour is transported from storage silos by truck.", task: "Add the destination shown in the diagram.", answer: "Flour is transported from storage silos to the production line by truck." },
      { prompt: "Flour is mixed with water and oil in a mixer.", task: "Use 'in order to' to explain the purpose of mixing.", answer: "Flour is mixed with water and oil in a mixer in order to form dough." },
      { prompt: "The dough is pressed into sheets by rollers.", task: "Use 'pass through' and a which-clause to explain the function of the rollers.", answer: "The dough passes through rollers, which press it into sheets." },
      { prompt: "The dough sheets are cut into strips.", task: "Replace 'cut' with a more precise verb.", answer: "The dough sheets are sliced into strips." },
      { prompt: "The dough strips are shaped.", task: "Use ', doing sth' to show the result of the action.", answer: "The dough strips are shaped, producing noodle discs." },
      { prompt: "The noodle discs, vegetables and spices are put into cups.", task: "Replace 'put' with a more natural verb and use 'together with'.", answer: "The noodle discs are placed into cups together with vegetables and spices." },
    ],
    p2Band55: {
      text: [
        [0, ", flour is transported from storage silos by truck. Flour is "],
        [1, " mixed with water and oil in a mixer. "],
        [2, ", the dough is pressed into sheets by rollers. "],
        [3, " that, the dough sheets are cut into strips. "],
        [4, " is to make the dough strips into noodle discs. In the "],
        [5, " stage, the noodle discs are cooked in oil and then dried. The noodle discs, vegetables and spices are "],
        [6, " put into cups. "],
        [7, ", the cups are labelled and sealed."],
      ],
      answers: ["First", "then", "Next", "After", "The following stage", "next", "then", "Finally"],
    },
    p2Band6: [
      { type: "fill", sentence: "In the i______ stage, flour is transported from storage silos by truck.", answer: "initial" },
      { type: "fill", sentence: "Flour is t______ mixed with water and oil in a mixer.", answer: "then" },
      { type: "fill", sentence: "N______, the dough is pressed into sheets by rollers.", answer: "Next" },
      { type: "fill", sentence: "A______ that, the dough sheets are cut into strips.", answer: "After" },
      { type: "fill", sentence: "The f______ stage is to make the dough strips into noodle discs.", answer: "following" },
      { type: "fill", sentence: "S__________, the noodle discs are cooked in oil and dried.", answer: "Subsequently" },
      {
        type: "choice",
        prompt: "Which pronoun should replace 'The cups'?",
        parts: ["The cups are labelled.", "The cups are sealed."],
        options: ["it", "they", "them"],
        answer: "they",
      },
      {
        type: "choice",
        prompt: "Can these two steps be combined using 'after being done'?",
        parts: ["The dough sheets are cut into strips.", "The dough strips are made into noodle discs."],
        options: ["Yes, because the subject is exactly the same.", "No, because the subject changes from dough sheets to dough strips."],
        answer: "No, because the subject changes from dough sheets to dough strips.",
      },
      {
        type: "combine",
        prompt: "Combine using and then. Use a pronoun to avoid repetition.",
        parts: ["Flour is transported from storage silos by truck.", "Flour is mixed with water and oil in a mixer."],
        answer: "Flour is transported from storage silos by truck, and then it is mixed with water and oil in a mixer.",
      },
      {
        type: "combine",
        prompt: "Combine using after doing.",
        parts: ["Flour is transported from storage silos by truck.", "Flour is mixed with water and oil in a mixer."],
        answer: "Flour is mixed with water and oil in a mixer after being transported from storage silos by truck.",
      },
      {
        type: "combine",
        prompt: "Combine using before doing.",
        parts: ["The noodle discs are cooked in oil.", "The noodle discs are dried."],
        answer: "The noodle discs are cooked in oil before being dried.",
      },
    ],
    p2Band65: [
      { type: "correction", prompt: "Correct the 'after which' clause.", sentence: "The noodle discs are cooked in oil, after which are dried.", answer: "The noodle discs are cooked in oil, after which they are dried." },
      { type: "correction", prompt: "Correct the relative clause.", sentence: "Flour is mixed with water and oil in a mixer, which dough is formed.", answer: "Flour is mixed with water and oil in a mixer, where dough is formed." },
      { type: "correction", prompt: "Correct the singular/plural reference error.", sentence: "The dough is pressed into sheets, which is then cut into strips.", answer: "The dough is pressed into sheets, which are then cut into strips." },
      { type: "correction", prompt: "Correct the 'followed by' structure.", sentence: "The dough sheets are cut into strips, followed by the strips are shaped into noodle discs.", answer: "The dough sheets are cut into strips, followed by the formation of these strips into noodle discs." },
      { prompt: "Use 'Once ... has/have been done, ...' to connect two steps.", parts: ["Flour is transported from storage silos by truck.", "It is mixed with water and oil in a mixer."], answer: "Once the flour has been transported from storage silos by truck, it is mixed with water and oil in a mixer." },
      { prompt: "Combine using 'before being done'.", parts: ["The noodle discs are cooked in oil.", "They are dried."], answer: "The noodle discs are cooked in oil before being dried." },
      { prompt: "Combine using 'after which'.", parts: ["Flour is mixed with water and oil to form dough.", "The dough is pressed into sheets by rollers."], answer: "Flour is mixed with water and oil to form dough, after which the dough is pressed into sheets by rollers." },
      { prompt: "Combine using 'which are then done'.", parts: ["The dough sheets are cut into strips.", "The strips are shaped into noodle discs."], answer: "The dough sheets are cut into strips, which are then shaped into noodle discs." },
      { prompt: "Combine using 'followed by + noun phrase'.", parts: ["The noodle discs are dried.", "The placing of the discs into cups with vegetables and spices."], answer: "The noodle discs are dried, followed by the placing of the discs into cups with vegetables and spices." },
    ],
  },

  recycling: {
    title: "Plastic Bottle Recycling",
    task: "The diagram below shows the process for recycling plastic bottles.",
    image: "https://images.writing9.com/646839d3f987923ffa686b743b1950f9.png",
    steps: [
      { active: "People put plastic bottles in recycling bins.", passive: "Plastic bottles are placed in recycling bins.", prompt6: "plastic bottles / place / recycling bins" },
      { active: "A truck collects and transports plastic bottles.", passive: "Plastic bottles are collected and transported by truck.", prompt6: "plastic bottles / collect and transport / truck" },
      { active: "Workers sort plastic bottles in a recycling centre.", passive: "Plastic bottles are sorted in a recycling centre.", prompt6: "plastic bottles / sort / recycling centre" },
      { active: "Machines compress plastic bottles into blocks.", passive: "Plastic bottles are compressed into blocks.", prompt6: "plastic bottles / compress / blocks" },
      { active: "Machines crush the blocks and wash the pieces.", passive: "The blocks are crushed and the pieces are washed.", prompt6: "blocks / crush / pieces / wash" },
      { active: "Machines produce plastic pellets.", passive: "Plastic pellets are produced.", prompt6: "plastic pellets / produce" },
      { active: "People heat the pellets to form raw material.", passive: "The pellets are heated to form raw material.", prompt6: "pellets / heat / raw material" },
      { active: "People pack the raw material.", passive: "The raw material is packed.", prompt6: "raw material / pack" },
      { active: "Factories produce end products.", passive: "End products are produced.", prompt6: "end products / produce" },
    ],
    band65: [
      { prompt: "Plastic bottles are put in recycling bins.", task: "Replace 'put' with a more natural verb.", answer: "Plastic bottles are placed in recycling bins." },
      { prompt: "Plastic bottles are collected by a collection truck.", task: "Use a which-clause to show the truck's function.", answer: "Plastic bottles are collected by a collection truck, which transports them to a recycling centre." },
      { prompt: "Plastic bottles are sorted in a recycling centre.", task: "Use 'conveyor belt', 'manually' and 'recyclable'.", answer: "In a recycling centre, recyclable bottles are manually sorted on a conveyor belt." },
      { prompt: "The blocks are crushed into small pieces.", task: "Use 'pass through' and add the machine detail from the diagram.", answer: "The blocks pass through a grinder and are crushed into small pieces." },
      { prompt: "The small pieces are washed.", task: "Add the purpose of washing.", answer: "The small pieces are washed to remove dirt and impurities." },
      { prompt: "The cleaned pieces are processed.", task: "Use ', doing sth' to show the result of the action.", answer: "The cleaned pieces are processed, producing plastic pellets." },
      { prompt: "The pellets are heated to form raw material.", task: "Replace 'form' with a more formal verb.", answer: "The pellets are heated and converted into raw material." },
      { prompt: "End products are produced.", task: "Use 'end products, including...' and include examples from the diagram.", answer: "End products, including T-shirts, bags, pencils and containers, are produced." },
    ],
    p2Band55: {
      text: [
        [0, ", plastic bottles are placed in recycling bins. "],
        [1, " that, the plastic bottles are collected and transported by truck. "],
        [2, " is to sort the plastic bottles in a recycling centre. "],
        [3, ", the plastic bottles are compressed into blocks. The blocks are "],
        [4, " crushed and the pieces are washed. In the "],
        [5, " stage, plastic pellets are produced. The pellets are "],
        [6, " heated to form raw material. "],
        [7, ", end products are produced."],
      ],
      answers: ["First", "After", "The following stage", "Next", "then", "next", "then", "Finally"],
    },
    p2Band6: [
      { type: "fill", sentence: "F______, plastic bottles are placed in recycling bins.", answer: "First" },
      { type: "fill", sentence: "A______ that, plastic bottles are collected and transported by truck.", answer: "After" },
      { type: "fill", sentence: "The f______ stage is to sort the plastic bottles in a recycling centre.", answer: "following" },
      { type: "fill", sentence: "N______, plastic bottles are compressed into blocks.", answer: "Next" },
      { type: "fill", sentence: "The blocks are t______ crushed and the pieces are washed.", answer: "then" },
      { type: "fill", sentence: "In the n______ stage, plastic pellets are produced.", answer: "next" },
      {
        type: "choice",
        prompt: "Which pronoun should replace 'The blocks'?",
        parts: ["The blocks are crushed.", "The blocks are washed."],
        options: ["it", "they", "them"],
        answer: "they",
      },
      {
        type: "choice",
        prompt: "Complete the sentence with 'before being' or 'after being'. Do not change the sentence order.",
        parts: ["Plastic bottles are sorted in a recycling centre _____ compressed into blocks."],
        options: ["before being", "after being"],
        answer: "before being",
      },
      {
        type: "combine",
        prompt: "Combine using and then. Use a pronoun to avoid repetition.",
        parts: ["Plastic bottles are placed in recycling bins.", "Plastic bottles are collected and transported by truck."],
        answer: "Plastic bottles are placed in recycling bins, and then they are collected and transported by truck.",
      },
      {
        type: "combine",
        prompt: "Combine using before doing.",
        parts: ["Plastic pellets are produced.", "Plastic pellets are heated to form raw material."],
        answer: "Plastic pellets are produced before being heated to form raw material.",
      },
      {
        type: "combine",
        prompt: "Combine using after doing.",
        parts: ["The raw material is packed.", "The raw material is used to produce end products."],
        answer: "The raw material is used to produce end products after being packed.",
      },
    ],
    p2Band65: [
      { type: "correction", prompt: "Correct the 'Once ... has/have been done' error.", sentence: "Once the blocks has been crushed, the pieces are washed.", answer: "Once the blocks have been crushed, the pieces are washed." },
      { type: "correction", prompt: "Correct the subject-reference problem.", sentence: "Plastic bottles are compressed into blocks before being crushed and washed.", answer: "Plastic bottles are compressed into blocks, after which the blocks are crushed and the pieces are washed." },
      { type: "correction", prompt: "Correct the 'after which' clause.", sentence: "Plastic pellets are produced, after which are heated to form raw material.", answer: "Plastic pellets are produced, after which they are heated to form raw material." },
      { type: "correction", prompt: "Correct the singular/plural reference error.", sentence: "Plastic pellets are produced, which is then heated to form raw material.", answer: "Plastic pellets are produced, which are then heated to form raw material." },
      { prompt: "Use 'Once ... has/have been done, ...' to connect two steps.", parts: ["Plastic bottles are collected and transported by truck.", "They are sorted in a recycling centre."], answer: "Once the plastic bottles have been collected and transported by truck, they are sorted in a recycling centre." },
      { prompt: "Combine using 'before being done'.", parts: ["The raw material is packed.", "It is used to produce end products."], answer: "The raw material is packed before being used to produce end products." },
      { prompt: "Combine using 'after which'.", parts: ["Plastic bottles are sorted in a recycling centre.", "They are compressed into blocks."], answer: "Plastic bottles are sorted in a recycling centre, after which they are compressed into blocks." },
      { prompt: "Combine using 'which are then done'.", parts: ["The pieces are washed.", "They are processed into plastic pellets."], answer: "The pieces are washed, which are then processed into plastic pellets." },
      { prompt: "Combine using 'followed by + noun phrase'.", parts: ["The pellets are heated to form raw material.", "The packing of the raw material."], answer: "The pellets are heated to form raw material, followed by the packing of the raw material." },
    ],
  },
};

// =====================
// 4. LIGHTWEIGHT UI COMPONENTS
// =====================

const Card = memo(function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-white p-5 shadow-sm">
      <h2 className="mb-4 text-xl font-bold text-slate-900">{title}</h2>
      {children}
    </div>
  );
});

const Tab = memo(function Tab({ value, label, activePractice, onSelect }: { value: string; label: string; activePractice: string; onSelect: (v: string) => void }) {
  return (
    <button
      onClick={() => onSelect(value)}
      role="tab"
      aria-selected={activePractice === value}
      className={`rounded-xl px-4 py-2 text-sm font-semibold ${
        activePractice === value ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700"
      }`}
    >
      {label}
    </button>
  );
});

// =====================
// 5. MAIN COMPONENT
// =====================

export default function IELTSProcessTrainerFullSystem() {
  const processData = useMemo(() => fixP2Band55Data(rawProcessData), []);

  const [processKey, setProcessKey] = useState("bamboo");
  const [level, setLevel] = useState("band55");
  const [activePractice, setActivePractice] = useState("practice1");
  const [scoreMap, setScoreMap] = useLocalStorage("ielts-process-scores", {});
  const [practiceState, setPracticeState] = useState(initialPracticeState);
  const [dragItem, setDragItem] = useState<string | { type: "blank"; index: number; value: string } | { type: "option"; value: string } | null>(null);
  const [p1Hint, setP1Hint] = useState<HintState>({ index: null, text: "" });
  const [p2Hint, setP2Hint] = useState<HintState>({ index: null, text: "" });
  const [writingHint, setWritingHint] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{ errors?: { type: string; original?: string }[] } | null>(null);
  const [band55SelfCheckVisible, setBand55SelfCheckVisible] = useState(false);
  const [band55Checklist, setBand55Checklist] = useState({
    passiveVoice: false,
    cohesiveDevices: false,
    correctOrder: false,
  });
  const [band55Evidence, setBand55Evidence] = useState({
    passiveVoice: "",
    cohesiveDevices: "",
  });
  const [band6SelfCheckVisible, setBand6SelfCheckVisible] = useState(false);
  const [band6Checklist, setBand6Checklist] = useState({
    cohesiveDevices: false,
    pronouns: false,
    structure: false,
  });
  const [band6Evidence, setBand6Evidence] = useState({
    cohesiveDevices: "",
    pronouns: "",
    structure: "",
  });
  const [band65SelfCheckVisible, setBand65SelfCheckVisible] = useState(false);
  const [band65Checklist, setBand65Checklist] = useState({
    details: false,
    complexStructure: false,
    stageLogic: false,
  });
  const [band65Evidence, setBand65Evidence] = useState({
    details: "",
    practice1: "",
    practice2: "",
  });
  const [p3TimerStarted, setP3TimerStarted] = useState(false);
  const [p3ElapsedSeconds, setP3ElapsedSeconds] = useState(0);
  const suggestedWritingSeconds = 20 * 60;

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  useEffect(() => {
    if (!p3TimerStarted) return;
    const timer = setInterval(() => {
      setP3ElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [p3TimerStarted]);

  const current = processData[processKey];
  const steps = current.steps;
  const scoreKey = `${processKey}-${level}`;
  const earned: ScoreEntry = scoreMap[scoreKey] || { p1: false, p2: false, p3: false };
  const totalScore = (earned.p1 ? 2 : 0) + (earned.p2 ? 3 : 0) + (earned.p3 ? 5 : 0);
  const achievement = totalScore < 4 ? "Bronze" : totalScore < 10 ? "Silver" : "Gold";

  const resetAllPracticeStates = useCallback(() => {
    setPracticeState(initialPracticeState);
    setP1Hint({ index: null, text: "" });
    setP2Hint({ index: null, text: "" });
    setWritingHint("");
    setAiFeedback(null);
    setAiLoading(false);
    setBand55SelfCheckVisible(false);
    setBand55Checklist({ passiveVoice: false, cohesiveDevices: false, correctOrder: false });
    setBand55Evidence({ passiveVoice: "", cohesiveDevices: "" });
    setBand6SelfCheckVisible(false);
    setBand6Checklist({ cohesiveDevices: false, pronouns: false, structure: false });
    setBand6Evidence({ cohesiveDevices: "", pronouns: "", structure: "" });
    setBand65SelfCheckVisible(false);
    setBand65Checklist({ details: false, complexStructure: false, stageLogic: false });
    setBand65Evidence({ details: "", practice1: "", practice2: "" });
    setDragItem(null);
    setP3TimerStarted(false);
    setP3ElapsedSeconds(0);
    // Reset scores for current process-level combination so old localStorage
    // data does not keep buttons disabled after switching.
    setScoreMap((prev) => {
      const current = prev[scoreKey];
      if (!current) return prev;
      return { ...prev, [scoreKey]: { p1: false, p2: false, p3: false } };
    });
  }, [scoreKey, setScoreMap]);

  const handleProcessOrLevelChange = useCallback(
    (newProcess: string, newLevel: string) => {
      setProcessKey(newProcess || processKey);
      setLevel(newLevel || level);
      resetAllPracticeStates();
    },
    [processKey, level, resetAllPracticeStates]
  );

  const award = useCallback(
    (practice: "p1" | "p2" | "p3") => {
      setScoreMap((prev) => {
        const currentEarned = prev[scoreKey] || { p1: false, p2: false, p3: false };
        if (currentEarned[practice]) return prev;
        return { ...prev, [scoreKey]: { ...currentEarned, [practice]: true } };
      });
    },
    [scoreKey, setScoreMap]
  );

  // =====================
  // PRACTICE 1
  // =====================

  const practice1Tasks = useMemo(() => {
    if (level === "band55") {
      const correctionTasks = band55PassiveCorrectionTasks[processKey] || [];
      const remainingPassiveTasks = steps.slice(3).map((s: StepType) => ({
        prompt: s.active,
        answer: s.passive,
        instruction: "Rewrite the active sentence in the passive voice.",
      }));
      return [...correctionTasks, ...remainingPassiveTasks];
    }
    if (level === "band6") {
      const correctionTasks = band6ProcessCorrectionTasks[processKey] || [];
      const remainingPromptTasks = steps.slice(3).map((s: StepType) => ({
        prompt: s.prompt6,
        answer: s.passive,
        instruction: "Use the words and the diagram to write a complete passive sentence.",
      }));
      return [...correctionTasks, ...remainingPromptTasks];
    }
    return current.band65.map((s: Band65Task) => ({
      prompt: s.prompt,
      answer: s.answer,
      instruction: s.task,
    }));
  }, [level, current, steps, processKey]);

  const p1ReflectionOptions = useMemo(() => {
    if (level !== "band65") return [];
    return shuffleArray(sentenceUpgradeReflectionOptions);
  }, [level]);

  const currentBand55LinkerJudgementTasks =
    band55LinkerJudgementTasks[processKey] || [];

  const checkP1 = useCallback(
    (index: number) => {
      const userAnswer = practiceState.p1Answers[index] || "";
      const ok = isAnswerCorrect(userAnswer, practice1Tasks[index].answer, level);

      const updatedFeedback = { ...practiceState.p1Feedback, [index]: ok };

      setPracticeState((prev) => ({ ...prev, p1Feedback: updatedFeedback }));

      const allSentencesCorrect = practice1Tasks.every((task, i) =>
        isAnswerCorrect(practiceState.p1Answers[i] || "", task.answer, level)
      );

      const reflectionCorrect =
        level !== "band65" ||
        (
          practiceState.p1ReflectionChecked &&
          sentenceUpgradeReflectionOptions.every((option) => {
            const selected = Boolean(practiceState.p1ReflectionAnswers[option.id]);
            return selected === option.correct;
          })
        );

      if (allSentencesCorrect && reflectionCorrect) {
        award("p1");
      }
    },
    [practiceState.p1Answers, practiceState.p1Feedback, practiceState.p1ReflectionAnswers, practiceState.p1ReflectionChecked, practice1Tasks, level, award]
  );

  const checkP1Reflection = useCallback(() => {
    const feedback: Record<string, boolean> = {};

    sentenceUpgradeReflectionOptions.forEach((option) => {
      const selected = Boolean(practiceState.p1ReflectionAnswers[option.id]);
      feedback[option.id] = selected === option.correct;
    });

    const reflectionCorrect = sentenceUpgradeReflectionOptions.every((option) => {
      const selected = Boolean(practiceState.p1ReflectionAnswers[option.id]);
      return selected === option.correct;
    });

    const allSentencesCorrect = practice1Tasks.every((task, i) =>
      isAnswerCorrect(practiceState.p1Answers[i] || "", task.answer, level)
    );

    setPracticeState((prev) => ({
      ...prev,
      p1ReflectionFeedback: feedback,
      p1ReflectionChecked: true,
    }));

    if (level === "band65" && reflectionCorrect && allSentencesCorrect) {
      award("p1");
    }
  }, [practiceState.p1ReflectionAnswers, practiceState.p1Answers, practice1Tasks, level, award]);

  const getP1Hint = useCallback(
    (index: number) => {
      if (level === "band55") {
        if (index < 3) {
          setP1Hint({
            index,
            text: `Task ${index + 1}: Check the passive form carefully: subject + be + past participle. Also check subject-verb agreement.`,
          });
        } else {
          setP1Hint({
            index,
            text: `Task ${index + 1}: Move the object to the subject position and use be + past participle. Keep useful details such as time, tools or materials.`,
          });
        }
      } else if (level === "band6") {
        if (index < 3) {
          setP1Hint({
            index,
            text: `Task ${index + 1}: Check the passive form, subject-verb agreement, verb patterns and common prepositions such as by, with and to.`,
          });
        } else {
          setP1Hint({
            index,
            text: `Task ${index + 1}: Use be + past participle. Add useful information from the keywords, such as time, tools, materials, results and prepositions.`,
          });
        }
      } else {
        setP1Hint({ index, text: `Task ${index + 1}: ${practice1Tasks[index].instruction}` });
      }
    },
    [level, practice1Tasks]
  );

  // =====================
  // PRACTICE 2
  // =====================

  const linkerOptions = ["After", "Next", "then", "Finally", "The following stage", "next", "First"];

  const dropToBlank = useCallback(
    (index: number) => {
      if (!dragItem) return;
      const value = typeof dragItem === "string" ? dragItem : dragItem.value;
      if (!value) return;
      setPracticeState((prev) => {
        const copy = [...prev.p2ParagraphAnswers];
        copy[index] = value;
        return { ...prev, p2ParagraphAnswers: copy };
      });
    },
    [dragItem]
  );

  const returnBlankToBox = useCallback(() => {
    if (!dragItem || typeof dragItem === "string" || dragItem.type !== "blank") return;
    setPracticeState((prev) => {
      const copy = [...prev.p2ParagraphAnswers];
      copy[dragItem.index] = "";
      return { ...prev, p2ParagraphAnswers: copy };
    });
    setDragItem(null);
  }, [dragItem]);

  const checkParagraph = useCallback(() => {
    const expected = current.p2Band55.answers;
    const feedback = expected.map((answer: string, i: number) => {
      return practiceState.p2ParagraphAnswers[i] === answer;
    });
    setPracticeState((prev) => ({ ...prev, p2ParagraphFeedback: feedback }));

    const paragraphCorrect = feedback.length > 0 && feedback.every(Boolean);

    const judgementTasks = band55LinkerJudgementTasks[processKey] || [];

    const linkerJudgementCorrect =
      level !== "band55" ||
      (practiceState.p2LinkerJudgementChecked &&
        judgementTasks.every((task) => {
          const selected = practiceState.p2LinkerJudgementAnswers?.[task.id];
          return selected === task.answer;
        }));

    if (paragraphCorrect && linkerJudgementCorrect) {
      award("p2");
    }
  }, [current, practiceState.p2ParagraphAnswers, practiceState.p2LinkerJudgementChecked, practiceState.p2LinkerJudgementAnswers, processKey, level, award]);

  const checkP2LinkerJudgement = useCallback(() => {
    const tasks = band55LinkerJudgementTasks[processKey] || [];
    const feedback: Record<string, boolean> = {};

    tasks.forEach((task) => {
      const selected = practiceState.p2LinkerJudgementAnswers?.[task.id];
      feedback[task.id] = selected === task.answer;
    });

    const judgementCorrect = tasks.every((task) => {
      const selected = practiceState.p2LinkerJudgementAnswers?.[task.id];
      return selected === task.answer;
    });

    const paragraphCorrect =
      practiceState.p2ParagraphFeedback.length > 0 &&
      practiceState.p2ParagraphFeedback.every(Boolean);

    setPracticeState((prev) => ({
      ...prev,
      p2LinkerJudgementFeedback: feedback,
      p2LinkerJudgementChecked: true,
    }));

    if (level === "band55" && paragraphCorrect && judgementCorrect) {
      award("p2");
    }
  }, [
    processKey,
    practiceState.p2LinkerJudgementAnswers,
    practiceState.p2ParagraphFeedback,
    level,
    award,
  ]);

  const getCohesionTasks = useCallback((): CohesionTask[] => (level === "band6" ? current.p2Band6 : current.p2Band65), [level, current]);

  const checkCohesion = useCallback(
    (index: number) => {
      const tasks = getCohesionTasks();
      const updatedAnswers = { ...practiceState.p2CohesionAnswers };
      const userAnswer = updatedAnswers[index] || "";
      const ok = isAnswerCorrect(userAnswer, tasks[index].answer, level);
      const updatedFeedback = { ...practiceState.p2CohesionFeedback, [index]: ok };

      setPracticeState((prev) => ({ ...prev, p2CohesionFeedback: updatedFeedback }));

      const allCorrect = tasks.every((task, i) => isAnswerCorrect(updatedAnswers[i] || "", task.answer, level));
      if (allCorrect) award("p2");
    },
    [getCohesionTasks, practiceState.p2CohesionAnswers, practiceState.p2CohesionFeedback, level, award]
  );

  const getP2Hint = useCallback(
    (index: number | null = null) => {
      if (level === "band55") {
        setP2Hint({
          index: null,
          text: "Look at the position of the blank: sentence beginning, after a be-verb, after 'After', or inside 'In the ___ stage'.",
        });
        return;
      }

      const tasks = getCohesionTasks();
      const task = tasks[index ?? 0];
      if (!task) return;

      if (level === "band6") {
        if (task.type === "fill") {
          setP2Hint({
            index,
            text: "Use the first letter, capitalisation and sentence position. For example, 't______' after a be-verb usually means 'then', while 'A______ that' means 'After that'.",
          });
          return;
        }

        if (task.type === "choice") {
          const prompt = (task as { prompt?: string }).prompt || "";
          if (prompt.includes("pronoun")) {
            setP2Hint({
              index,
              text: "Check whether the noun is singular or plural. Use 'it' for one thing, 'they' for plural subjects, and 'them' for plural objects.",
            });
          } else if (prompt.includes("before") || prompt.includes("after")) {
            setP2Hint({
              index,
              text: "Keep the sentence order unchanged. Choose 'before being' or 'after being' according to which action happens first.",
            });
          } else {
            setP2Hint({
              index,
              text: "Check the relationship between the two steps: subject reference, step order and whether the same item continues through both actions.",
            });
          }
          return;
        }

        const prompt = task.prompt || "";
        if (prompt.includes("and then")) {
          setP2Hint({
            index,
            text: "Join the two actions with ', and then'. Replace the repeated noun with 'it', 'they' or 'them'.",
          });
        } else if (prompt.includes("before doing")) {
          setP2Hint({
            index,
            text: "Use 'before being + past participle' when the first action happens earlier and the same item continues to the next step.",
          });
        } else if (prompt.includes("after doing")) {
          setP2Hint({
            index,
            text: "Put the later action in the main clause, then use 'after being + past participle' to show the earlier action.",
          });
        } else {
          setP2Hint({
            index,
            text: "Check whether the same subject continues. If it does, you can combine the steps with 'and then', 'before being' or 'after being'.",
          });
        }
        return;
      }

      if (level === "band65") {
        if (task.type === "correction") {
          const sentence = (task as { sentence?: string }).sentence || "";
          const prompt = (task as { prompt?: string }).prompt || "";

          if (prompt.includes("Once")) {
            setP2Hint({ index, text: "Use 'Once + subject + has/have been + past participle'. Check both 'has/have' and 'been'." });
          } else if (prompt.includes("subject-reference")) {
            setP2Hint({ index, text: "Check whether the subject before and after 'being' is the same. If the subject changes, use another structure such as 'after which'." });
          } else if (prompt.includes("after which")) {
            setP2Hint({ index, text: "After 'after which', use a complete clause with a clear subject, such as 'they are...' or 'the sheets are...'." });
          } else if (prompt.includes("singular/plural")) {
            setP2Hint({ index, text: "Check what 'which' refers to. Use 'which is' for one thing or an uncountable product, and 'which are' for plural things." });
          } else if (prompt.includes("followed by")) {
            setP2Hint({ index, text: "After 'followed by', use a noun phrase, such as 'the compression of...' or 'the weaving of...'. Do not use a full clause." });
          } else if (prompt.includes("relative clause") || sentence.includes("mixer")) {
            setP2Hint({ index, text: "Use 'where' when you refer to a place, container or machine where an action happens. Use 'which' when you refer to a thing." });
          } else {
            setP2Hint({ index, text: "Check the cohesive structure carefully. Make sure the connector matches the grammar after it." });
          }
          return;
        }

        if (task.type === "choice") {
          setP2Hint({
            index,
            text: "Choose the best structure by checking the grammar relationship. 'After which' refers to the whole previous step. 'Which is/are then done' refers to the result or product from the first step. 'Followed by + noun phrase' means the second action should become a noun phrase, not a full sentence.",
          });
          return;
        }

        const prompt = (task as { prompt?: string }).prompt || "";
        if (prompt.includes("Once")) {
          setP2Hint({ index, text: "Use 'Once + subject + has/have been + past participle' to show that one step is completed before the next step starts." });
        } else if (prompt.includes("before being")) {
          setP2Hint({ index, text: "Use 'before being + past participle' when the same item goes through two actions in order." });
        } else if (prompt.includes("after which")) {
          setP2Hint({ index, text: "Use 'after which' when the next action happens after the whole previous step. After it, write a complete clause." });
        } else if (prompt.includes("which is") || prompt.includes("which are")) {
          setP2Hint({ index, text: "Use 'which is/are then + past participle' when the result of the first step becomes the thing processed in the next step. Check singular/plural carefully." });
        } else if (prompt.includes("followed by")) {
          setP2Hint({ index, text: "After 'followed by', use a noun phrase, such as 'the compression of...' or 'the packing of...'. Do not use a full clause." });
        } else {
          setP2Hint({ index, text: "Check subject reference, step order and the grammar required by the target cohesive structure." });
        }
        return;
      }
    },
    [level, getCohesionTasks]
  );

  const renderBlank = (index: number) => {
    const checked = practiceState.p2ParagraphFeedback.length > 0;
    const ok = practiceState.p2ParagraphFeedback[index];
    const currentAnswer = practiceState.p2ParagraphAnswers[index] || "";

    return (
      <span
        draggable={Boolean(currentAnswer)}
        onDragStart={() =>
          currentAnswer &&
          setDragItem({ type: "blank", index, value: currentAnswer })
        }
        onDragOver={(e: React.DragEvent) => e.preventDefault()}
        onDrop={() => dropToBlank(index)}
        role="textbox"
        aria-label={`Blank ${index + 1} for linker word`}
        aria-readonly="true"
        className={`mx-1 inline-flex min-h-[28px] min-w-[105px] items-center justify-center rounded border-b-2 px-2 text-center align-middle ${
          checked
            ? ok
              ? "border-green-500 bg-green-50 text-green-700"
              : "border-red-500 bg-red-50 text-red-700"
            : "border-slate-600 bg-white"
        } ${currentAnswer ? "cursor-grab" : ""}`}
      >
        {currentAnswer || <span className="invisible">blank</span>}
      </span>
    );
  };

  const renderBand55Paragraph = () => (
    <p className="leading-10">
      {current.p2Band55.text.map((chunk: [number, string], i: number) => (
        <span key={i}>
          {renderBlank(chunk[0])}
          {chunk[1]}
        </span>
      ))}
    </p>
  );

  // =====================
  // PRACTICE 3
  // =====================

  const wordCount = practiceState.p3Writing.trim() ? practiceState.p3Writing.trim().split(/\s+/).filter(Boolean).length : 0;
  const wordRequirement = level === "band55" ? 70 : level === "band6" ? 80 : 100;
  const wordTargetRange = level === "band55" ? "70-80" : level === "band6" ? "80-100" : "100-120";
  const aiChecked = Boolean(aiFeedback);
  const aiErrors = Array.isArray(aiFeedback?.errors) ? aiFeedback.errors : [];
  const aiGrammarCount = aiErrors.filter((e: { type: string }) => e.type === "grammar").length;
  const aiLexisCount = aiErrors.filter((e: { type: string }) => e.type === "lexis").length;
  const aiSpellingCount = aiErrors.filter((e: { type: string }) => e.type === "spelling").length;
  const aiCohesionCount = aiErrors.filter((e: { type: string }) => e.type === "cohesion").length;
  const aiTaskCount = aiErrors.filter((e: { type: string }) => e.type === "task").length;
  const band55ChecklistComplete =
    level !== "band55" ||
    (band55Checklist.passiveVoice && band55Checklist.cohesiveDevices && band55Checklist.correctOrder && band55Evidence.passiveVoice.trim() && band55Evidence.cohesiveDevices.trim());
  const band6ChecklistComplete =
    level !== "band6" ||
    (band6Checklist.cohesiveDevices && band6Checklist.pronouns && band6Checklist.structure && band6Evidence.cohesiveDevices.trim() && band6Evidence.pronouns.trim() && band6Evidence.structure.trim());
  const band65ChecklistComplete =
    level !== "band65" ||
    (band65Checklist.details && band65Checklist.complexStructure && band65Checklist.stageLogic && band65Evidence.details.trim() && band65Evidence.practice1.trim() && band65Evidence.practice2.trim());
  const aiHasNoErrors = aiChecked && aiErrors.length === 0;

  const finalReflectionComplete = practiceState.p3Reflection.every(
    (item: string) => item.trim().length > 0
  );

  const submitPractice3 = useCallback(() => {
    if (!aiHasNoErrors) {
      setWritingHint(
        "Please revise your paragraph and run ChatGPT Check again. You can submit only when no language errors are detected."
      );
      return;
    }

    if (!finalReflectionComplete) {
      setWritingHint("Please complete the Final Reflection before submitting.");
      return;
    }

    award("p3");
    setWritingHint("Practice 3 submitted successfully. You earned 5 points.");
  }, [aiHasNoErrors, finalReflectionComplete, award]);

  const getWritingHint = useCallback(() => {
    if (!practiceState.p3Submitted) {
      if (level === "band55") {
        setWritingHint("Band 5.5: Use present simple passive to describe the process. Add basic linkers such as First, Then, Finally.");
      } else if (level === "band6") {
        setWritingHint("Band 6: Use present simple passive and a range of linkers. Use pronouns such as it, they or them to avoid repetition.");
      } else {
        setWritingHint("Band 6.5: Use present simple passive, include more diagram details, and combine sentences using complex structures such as after which, followed by, and before/after being done.");
      }
      return;
    }

    if (aiErrors.length > 0) {
      setWritingHint("ChatGPT has marked the error types only. Revise the paragraph yourself and run ChatGPT Check again.");
      return;
    }

    if (!finalReflectionComplete) {
      setWritingHint("No language errors were detected by AI. Complete the Final Reflection and submit Practice 3 to earn points.");
      return;
    }

    setWritingHint("Well done. All errors corrected and reflection completed.");
  }, [practiceState.p3Submitted, level, aiErrors.length, finalReflectionComplete]);

  const handleBand55SelfCheck = useCallback(() => {
    if (!practiceState.p3Writing.trim()) {
      setWritingHint("Please write your paragraph before completing the self-checklist.");
      return;
    }

    if (wordCount < wordRequirement) {
      setWritingHint(`Please write at least ${wordRequirement} words first. Target range: ${wordTargetRange} words. Current: ${wordCount}.`);
      return;
    }

    setWritingHint("");
    setBand55SelfCheckVisible(true);
  }, [practiceState.p3Writing, wordCount, wordRequirement, wordTargetRange]);

  const handleBand6SelfCheck = useCallback(() => {
    if (!practiceState.p3Writing.trim()) {
      setWritingHint("Please write your paragraph before completing the self-checklist.");
      return;
    }

    if (wordCount < wordRequirement) {
      setWritingHint(`Please write at least ${wordRequirement} words first. Target range: ${wordTargetRange} words. Current: ${wordCount}.`);
      return;
    }

    setWritingHint("");
    setBand6SelfCheckVisible(true);
  }, [practiceState.p3Writing, wordCount, wordRequirement, wordTargetRange]);

  const handleBand65SelfCheck = useCallback(() => {
    if (!practiceState.p3Writing.trim()) {
      setWritingHint("Please write your paragraph before completing the self-checklist.");
      return;
    }

    if (wordCount < wordRequirement) {
      setWritingHint(`Please write at least ${wordRequirement} words first. Target range: ${wordTargetRange} words. Current: ${wordCount}.`);
      return;
    }

    setWritingHint("");
    setBand65SelfCheckVisible(true);
  }, [practiceState.p3Writing, wordCount, wordRequirement, wordTargetRange]);

  const getAIFeedback = useCallback(async () => {
    if (level === "band55" && !band55ChecklistComplete) {
      setWritingHint("Complete the self-checklist before using ChatGPT Check.");
      return;
    }

    if (level === "band6" && !band6ChecklistComplete) {
      setWritingHint("Complete the self-checklist before using ChatGPT Check.");
      return;
    }

    if (level === "band65" && !band65ChecklistComplete) {
      setWritingHint("Complete the self-checklist before using ChatGPT Check.");
      return;
    }

    if (!practiceState.p3Writing.trim()) {
      setWritingHint("Please write your paragraph first before requesting ChatGPT feedback.");
      return;
    }

    if (wordCount < wordRequirement) {
      setWritingHint(`Please write at least ${wordRequirement} words before ChatGPT checking. Target range: ${wordTargetRange} words. Current: ${wordCount}.`);
      return;
    }

    setAiLoading(true);
    setWritingHint("");
    setAiFeedback(null);

    try {
      const response = await fetch("/api/ai-feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          processTitle: current.title,
          processTask: current.task,
          level,
          writing: practiceState.p3Writing,
          feedbackMode: "error-types-only",
          instruction: "Mark language error types only. Do not provide corrected answers or rewritten sentences. Return original phrases and error types only.",
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(errorData?.error || "ChatGPT feedback request failed.");
      }

      const data = await response.json();
      setAiFeedback(data);
      setPracticeState((prev) => ({ ...prev, p3Submitted: true }));
    } catch (error) {
      console.error(error);
      setWritingHint(error instanceof Error ? error.message : "ChatGPT feedback is temporarily unavailable. Please check the backend API route or try again later.");
    } finally {
      setAiLoading(false);
    }
  }, [practiceState.p3Writing, current.title, current.task, level, wordCount, wordRequirement, wordTargetRange, band55ChecklistComplete, band6ChecklistComplete, band65ChecklistComplete]);

  const renderAIErrorMarker = (error: { type: string; original?: string }, index: number) => {
    const typeColor =
      error.type === "grammar"
        ? "bg-red-100 text-red-700 border-red-200"
        : error.type === "spelling"
        ? "bg-purple-100 text-purple-700 border-purple-200"
        : error.type === "lexis"
        ? "bg-yellow-100 text-yellow-700 border-yellow-200"
        : "bg-blue-100 text-blue-700 border-blue-200";

    return (
      <div key={index} className={`rounded-xl border p-3 ${typeColor}`}>
        <p className="text-xs font-bold uppercase tracking-wide">{error.type}</p>
        <p className="mt-1 font-semibold">{error.original || "A language issue was detected."}</p>
      </div>
    );
  };

  const getPractice1Sections = () => {
    if (level === "band55") {
      return [
        {
          title: "Part A - Correct Passive Voice Errors",
          description:
            "Tasks 1-3 help you notice common passive voice errors, such as missing be-verbs, wrong past participles and subject-verb agreement problems.",
          tasks: practice1Tasks.slice(0, 3),
          startIndex: 0,
        },
        {
          title: "Part B - Rewrite Active Sentences in the Passive Voice",
          description:
            "Rewrite the remaining active sentences in the passive voice. Keep useful details such as time, tools, materials and results.",
          tasks: practice1Tasks.slice(3),
          startIndex: 3,
        },
      ];
    }

    if (level === "band6") {
      return [
        {
          title: "Part A - Correct Process Sentence Errors",
          description:
            "Tasks 1-3 help you notice common process-sentence errors, such as passive form, subject-verb agreement, verb patterns and prepositions.",
          tasks: practice1Tasks.slice(0, 3),
          startIndex: 0,
        },
        {
          title: "Part B - Write Complete Passive Sentences",
          description:
            "Use the keywords and the diagram to write complete passive sentences. Pay attention to tools, materials, results and prepositions.",
          tasks: practice1Tasks.slice(3),
          startIndex: 3,
        },
      ];
    }

    return [
      {
        title: "Sentence Upgrade Tasks",
        description:
          "Upgrade the basic sentences by using more precise words, useful diagram details, relative clauses, purpose phrases or result structures.",
        tasks: practice1Tasks,
        startIndex: 0,
      },
    ];
  };

  const renderPractice1 = () => {
    const practice1Sections = getPractice1Sections();

    return (
      <Card
        title={
          level === "band55"
            ? "Practice 1 - Active to Passive"
            : level === "band6"
            ? "Practice 1 - Passive Voice"
            : "Practice 1 - Sentence Upgrade"
        }
      >
        <p className="mb-4 text-sm text-slate-600">
          Complete Practice 1 to earn 2 points.
          {level === "band55" &&
            " First correct passive voice errors, then rewrite active sentences in the passive voice."}
          {level === "band6" &&
            " First correct process-sentence errors, then use the words and the diagram to write complete passive sentences."}
          {level === "band65" &&
            " You also need to pass the Sentence Upgrade Reflection."}
        </p>

        <div className="space-y-6">
          {practice1Sections.map((section) => (
            <div key={section.title} className="rounded-2xl border bg-white p-4">
              <div className="mb-4 rounded-xl bg-slate-50 p-3">
                <p className="font-bold text-slate-800">{section.title}</p>
                <p className="mt-1 text-sm text-slate-600">{section.description}</p>
              </div>

              <div className="space-y-4">
                {section.tasks.map((task, localIndex) => {
                  const i = section.startIndex + localIndex;

                  return (
                    <div key={i} className="rounded-xl border bg-slate-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {level === "band55" && i < 3
                          ? `Correction Task ${i + 1}`
                          : level === "band55"
                          ? `Passive Task ${i + 1}`
                          : level === "band6" && i < 3
                          ? `Correction Task ${i + 1}`
                          : level === "band6"
                          ? `Passive Sentence Task ${i + 1}`
                          : `Task ${i + 1}`}
                      </p>

                      <p className="mt-1 text-sm font-semibold text-slate-700">
                        {task.instruction}
                      </p>

                      <p className="mt-2 rounded-lg bg-white p-3">{task.prompt}</p>

                      {p1Hint.index === i && p1Hint.text && (
                        <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
                          {p1Hint.text}
                        </div>
                      )}

                      <input
                        value={practiceState.p1Answers[i] || ""}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setPracticeState((prev) => ({
                            ...prev,
                            p1Answers: { ...prev.p1Answers, [i]: e.target.value },
                          }))
                        }
                        className="mt-3 w-full rounded-xl border p-2"
                        placeholder="Write your answer here..."
                        aria-label={`Answer for task ${i + 1}`}
                      />

                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => checkP1(i)}
                          className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white"
                        >
                          Check
                        </button>
                        <button
                          onClick={() => getP1Hint(i)}
                          className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
                        >
                          Hint
                        </button>
                      </div>

                      {practiceState.p1Feedback[i] !== undefined && (
                        <div
                          className={`mt-3 rounded-xl p-3 text-sm ${
                            practiceState.p1Feedback[i]
                              ? "bg-green-50 text-green-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {practiceState.p1Feedback[i]
                            ? "Correct."
                            : `Suggested answer: ${task.answer}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {level === "band65" && (
          <div className="mt-5 rounded-2xl border bg-purple-50 p-4">
            <p className="font-bold text-purple-900">Sentence Upgrade Reflection</p>
            <p className="mt-1 text-sm text-purple-800">
              Look back at Practice 1. Which methods are useful for upgrading
              process-diagram sentences? Tick all suitable choices.
            </p>

            <div className="mt-3 space-y-2 text-sm text-purple-900">
              {p1ReflectionOptions.map((option) => {
                const checked = Boolean(practiceState.p1ReflectionAnswers?.[option.id]);
                const feedback = practiceState.p1ReflectionFeedback?.[option.id];

                return (
                  <label
                    key={option.id}
                    className={`flex gap-2 rounded-xl border p-3 ${
                      feedback === undefined
                        ? "bg-white"
                        : feedback
                        ? "border-green-300 bg-green-50 text-green-800"
                        : "border-red-300 bg-red-50 text-red-800"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setPracticeState((prev) => ({
                          ...prev,
                          p1ReflectionAnswers: {
                            ...prev.p1ReflectionAnswers,
                            [option.id]: e.target.checked,
                          },
                          p1ReflectionChecked: false,
                          p1ReflectionFeedback: null,
                        }))
                      }
                    />
                    <span>{option.text}</span>
                  </label>
                );
              })}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                onClick={checkP1Reflection}
                className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Check Reflection
              </button>
            </div>

            {practiceState.p1ReflectionChecked && (
              <div
                className={`mt-3 rounded-xl p-3 text-sm ${
                  sentenceUpgradeReflectionOptions.every((option) => {
                    const selected = Boolean(practiceState.p1ReflectionAnswers?.[option.id]);
                    return selected === option.correct;
                  })
                    ? "bg-green-50 text-green-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {sentenceUpgradeReflectionOptions.every((option) => {
                  const selected = Boolean(practiceState.p1ReflectionAnswers?.[option.id]);
                  return selected === option.correct;
                })
                  ? "Correct. These are suitable ways to upgrade process-diagram sentences."
                  : "Check again. Some options are not suitable for IELTS process diagrams."}
              </div>
            )}

            {!earned.p1 && (
              <p className="mt-3 text-xs text-purple-800">
                To earn 2 points for Practice 1, complete all sentence-upgrade
                tasks correctly and pass this reflection check.
              </p>
            )}
          </div>
        )}

        {p1Hint.text && p1Hint.index === null && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
            {p1Hint.text}
          </div>
        )}
      </Card>
    );
  };

  const getPractice2Sections = () => {
    const tasks = getCohesionTasks();

    if (level === "band65") {
      return [
        {
          title: "Part A - Correct Cohesive Structure Errors",
          description:
            "Correct common errors in complex cohesive structures, such as 'Once ... has/have been done', 'after which', 'which is/are then done', 'where' clauses and 'followed by + noun phrase'.",
          tasks: tasks.filter((task) => task.type === "correction"),
        },
        {
          title: "Part B - Combine the Sentences",
          description:
            "Combine the sentence pairs using the target structures. Keep the meaning clear and make sure the grammar after each cohesive device is correct.",
          tasks: tasks.filter((task) => task.type !== "correction"),
        },
      ];
    }

    return [
      {
        title: "Practice Tasks",
        description:
          level === "band6"
            ? "Complete the cohesive devices, analyse sentence relationships and combine the sentence pairs."
            : "",
        tasks,
      },
    ];
  };

  const renderPractice2 = () => {
    if (level === "band55") {
      return (
        <Card title="Practice 2 - Cohesive Devices">
          <p className="mb-4 text-sm text-slate-600">
            Complete Practice 2 to earn 3 points. Part A asks you to drag cohesive
            devices into the process paragraph. Part B asks you to judge whether the
            linker sentences are correct.
          </p>

          <div className="rounded-2xl border bg-white p-4">
            <div className="mb-4 rounded-xl bg-slate-50 p-3">
              <p className="font-bold text-slate-800">Part A - Drag Cohesive Devices</p>
              <p className="mt-1 text-sm text-slate-600">
                In the text below some words are missing. Drag words from the box below
                to the appropriate place in the text. To undo an answer choice, drag the
                word back to the box below the text.
              </p>
            </div>

            <div className="rounded-2xl border bg-slate-50 p-5">
              {renderBand55Paragraph()}
            </div>

            <div
              className="mt-4 flex flex-wrap gap-2 rounded-2xl border bg-white p-4"
              onDragOver={(e: React.DragEvent) => e.preventDefault()}
              onDrop={returnBlankToBox}
            >
              {linkerOptions.map((option: string) => (
                <div
                  key={option}
                  draggable
                  onDragStart={() => setDragItem({ type: "option", value: option })}
                  role="button"
                  tabIndex={0}
                  className="cursor-grab rounded-xl border bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700"
                >
                  {option}
                </div>
              ))}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                onClick={() => getP2Hint()}
                className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
              >
                Hint
              </button>
              <button
                onClick={checkParagraph}
                className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Check Drag Task
              </button>
              <button
                onClick={resetAllPracticeStates}
                className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
              >
                Reset
              </button>
            </div>

            {p2Hint.text && (
              <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
                {p2Hint.text}
              </div>
            )}

            {practiceState.p2ParagraphFeedback.length > 0 && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-4">
                {practiceState.p2ParagraphFeedback.map((ok: boolean, i: number) => (
                  <div
                    key={i}
                    className={`rounded-xl border p-3 text-sm ${
                      ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
                    }`}
                  >
                    Blank {i + 1}: {ok ? "Correct" : "Check again"}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 rounded-2xl border bg-white p-4">
            <div className="mb-4 rounded-xl bg-slate-50 p-3">
              <p className="font-bold text-slate-800">Part B - Linker Position Check</p>
              <p className="mt-1 text-sm text-slate-600">
                Decide whether each sentence is correct. Focus on linker position,
                &quot;then&quot;, &quot;After that&quot;, and the difference between &quot;In the next stage, ...&quot;
                and &quot;The next stage is to...&quot;.
              </p>
            </div>

            <div className="space-y-3 text-sm text-slate-800">
              {currentBand55LinkerJudgementTasks.map((task, index) => {
                const selected =
                  practiceState.p2LinkerJudgementAnswers?.[task.id];
                const feedback =
                  practiceState.p2LinkerJudgementFeedback?.[task.id];
                const showHint =
                  practiceState.p2LinkerJudgementHint === task.id;

                return (
                  <div
                    key={task.id}
                    className={`rounded-xl border p-3 ${
                      feedback === undefined
                        ? "bg-slate-50"
                        : feedback
                        ? "border-green-300 bg-green-50 text-green-800"
                        : "border-red-300 bg-red-50 text-red-800"
                    }`}
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Statement {index + 1}
                    </p>
                    <p className="mt-1 rounded-lg bg-white p-3">{task.statement}</p>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPracticeState((prev) => ({
                            ...prev,
                            p2LinkerJudgementAnswers: {
                              ...prev.p2LinkerJudgementAnswers,
                              [task.id]: true,
                            },
                            p2LinkerJudgementChecked: false,
                            p2LinkerJudgementFeedback: null,
                          }))
                        }
                        className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                          selected === true
                            ? "border-blue-500 bg-blue-50 text-blue-700"
                            : "bg-white text-slate-700"
                        }`}
                      >
                        True
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPracticeState((prev) => ({
                            ...prev,
                            p2LinkerJudgementAnswers: {
                              ...prev.p2LinkerJudgementAnswers,
                              [task.id]: false,
                            },
                            p2LinkerJudgementChecked: false,
                            p2LinkerJudgementFeedback: null,
                          }))
                        }
                        className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                          selected === false
                            ? "border-blue-500 bg-blue-50 text-blue-700"
                            : "bg-white text-slate-700"
                        }`}
                      >
                        False
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPracticeState((prev) => ({
                            ...prev,
                            p2LinkerJudgementHint:
                              prev.p2LinkerJudgementHint === task.id ? null : task.id,
                          }))
                        }
                        className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
                      >
                        Hint
                      </button>
                    </div>

                    {showHint && (
                      <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
                        {task.hint}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                onClick={checkP2LinkerJudgement}
                className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white"
              >
                Check Linker Position
              </button>
            </div>

            {practiceState.p2LinkerJudgementChecked && (
              <div
                className={`mt-3 rounded-xl p-3 text-sm ${
                  currentBand55LinkerJudgementTasks.every((task) => {
                    const selected =
                      practiceState.p2LinkerJudgementAnswers?.[task.id];
                    return selected === task.answer;
                  })
                    ? "bg-green-50 text-green-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {currentBand55LinkerJudgementTasks.every((task) => {
                  const selected =
                    practiceState.p2LinkerJudgementAnswers?.[task.id];
                  return selected === task.answer;
                })
                  ? "Correct. You understand the basic positions and structures of process linkers."
                  : "Check again. Use the hints to review linker position and 'is to + verb'."}
              </div>
            )}

            {!earned.p2 && (
              <p className="mt-3 text-xs text-slate-600">
                To earn 3 points for Practice 2, complete both Part A and Part B
                correctly.
              </p>
            )}
          </div>
        </Card>
      );
    }

    const tasks: CohesionTask[] = level === "band6" ? current.p2Band6 : current.p2Band65;
    const practice2Sections = getPractice2Sections();

    return (
      <Card title="Practice 2 - Cohesive Devices">
        {level === "band6" && (
          <p className="mb-4 text-sm text-slate-600">
            Complete Practice 2 to earn 3 points. Complete the missing cohesive
            devices, analyse sentence relationships and combine the sentence pairs.
          </p>
        )}

        {level === "band65" && (
          <p className="mb-4 text-sm text-slate-600">
            Complete Practice 2 to earn 3 points. Part A asks you to correct common
            cohesive-structure errors. Part B asks you to combine sentence pairs
            using target cohesive structures.
          </p>
        )}

        <div className="space-y-6">
          {practice2Sections.map((section) => (
            <div key={section.title} className="rounded-2xl border bg-white p-4">
              <div className="mb-4 rounded-xl bg-slate-50 p-3">
                <p className="font-bold text-slate-800">{section.title}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {section.description}
                </p>
              </div>

              <div className="space-y-4">
                {section.tasks.map((task) => {
                  const i = tasks.indexOf(task);

                  return (
                    <div key={i} className="rounded-xl border bg-slate-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Task {i + 1}
                      </p>

                      {task.type === "fill" ? (
                        <p className="mt-2 rounded-lg bg-white p-3">
                          {task.sentence}
                        </p>
                      ) : task.type === "choice" ? (
                        <div className="mt-2 rounded-lg bg-white p-3">
                          <p className="font-semibold">{task.prompt}</p>
                          {task.parts?.map((part: string, index: number) => (
                            <p key={index} className="mt-1">
                              {task.parts.length > 1 ? `${index + 1}. ` : ""}
                              {part}
                            </p>
                          ))}
                          <div className="mt-3 space-y-2">
                            {task.options.map((option: string) => (
                              <button
                                key={option}
                                onClick={() =>
                                  setPracticeState((prev) => ({
                                    ...prev,
                                    p2CohesionAnswers: {
                                      ...prev.p2CohesionAnswers,
                                      [i]: option,
                                    },
                                  }))
                                }
                                className={`block w-full rounded-xl border p-2 text-left text-sm ${
                                  practiceState.p2CohesionAnswers[i] === option
                                    ? "border-blue-500 bg-blue-50 text-blue-700"
                                    : "bg-white"
                                }`}
                              >
                                {option}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : task.type === "correction" ? (
                        <div className="mt-2 rounded-lg bg-white p-3">
                          <p className="font-semibold">{task.prompt}</p>
                          <p className="mt-2">{task.sentence}</p>
                        </div>
                      ) : (
                        <div className="mt-2 rounded-lg bg-white p-3">
                          <p className="font-semibold">{task.prompt}</p>
                          {Array.isArray(task.parts) && (
                            <>
                              <p>1. {task.parts[0]}</p>
                              <p>2. {task.parts[1]}</p>
                            </>
                          )}
                        </div>
                      )}

                      {p2Hint.index === i && p2Hint.text && (
                        <div className="mt-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
                          {p2Hint.text}
                        </div>
                      )}

                      {task.type !== "choice" && (
                        <input
                          value={practiceState.p2CohesionAnswers[i] || ""}
                          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                            setPracticeState((prev) => ({
                              ...prev,
                              p2CohesionAnswers: {
                                ...prev.p2CohesionAnswers,
                                [i]: e.target.value,
                              },
                            }))
                          }
                          className="mt-3 w-full rounded-xl border p-2"
                          placeholder="Write your answer here..."
                        />
                      )}

                      <div className="mt-3 flex gap-2">
                        <button
                          onClick={() => checkCohesion(i)}
                          className="rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white"
                        >
                          Check
                        </button>
                        <button
                          onClick={() => getP2Hint(i)}
                          className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
                        >
                          Hint
                        </button>
                      </div>

                      {practiceState.p2CohesionFeedback[i] !== undefined && (
                        <div
                          className={`mt-3 rounded-xl p-3 text-sm ${
                            practiceState.p2CohesionFeedback[i]
                              ? "bg-green-50 text-green-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {practiceState.p2CohesionFeedback[i]
                            ? "Correct."
                            : `Suggested answer: ${task.answer}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>
    );
  };

  const finalReflectionQuestions =
    level === "band55"
      ? [
          "What passive voice pattern did you check or correct?",
          "What cohesive device did you use to show the order clearly?",
          "What will you check first next time?",
        ]
      : level === "band6"
      ? [
          "What sentence-combining structure did you use or improve?",
          "What repeated noun did you replace with a pronoun?",
          "What will you check first next time?",
        ]
      : [
          "What sentence-upgrade expression did you use or improve?",
          "What cohesive structure from Practice 2 did you use or improve?",
          "What will you check first next time?",
        ];

  const renderPractice3 = () => (
    <Card title="Practice 3 - Timed Writing - Body Paragraph">
      <div className="mb-4 rounded-2xl border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-slate-800">Suggested time: within 20 minutes</p>
            <p className="mt-1 text-sm text-slate-600">
              Timer: {formatTime(p3ElapsedSeconds)} / 20:00
            </p>
          </div>
          <button
            onClick={() => {
              setP3TimerStarted(false);
              setP3ElapsedSeconds(0);
            }}
            className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
          >
            Reset Timer
          </button>
        </div>

        {p3ElapsedSeconds > suggestedWritingSeconds && (
          <div className="mt-3 rounded-xl border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-700">
            You have passed the suggested 20-minute limit. Try to finish and review your paragraph.
          </div>
        )}
      </div>
      {level === "band55" && (
        <div className="mt-4 rounded-2xl border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-800">Before ChatGPT Check</p>
              <p className="mt-1 text-sm text-slate-600">Tick the boxes only if you have checked your paragraph carefully. For some items, copy one example from your paragraph.</p>
            </div>
            <button
              onClick={handleBand55SelfCheck}
              className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
            >
              Submit for Self-check
            </button>
          </div>

          {band55SelfCheckVisible && (
            <div className="mt-3 space-y-3 text-sm text-slate-700">
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band55Checklist.passiveVoice} onChange={(e) => setBand55Checklist((prev) => ({ ...prev, passiveVoice: e.target.checked }))} />
                  <span>Have you used passive voice to describe the process?</span>
                </label>
                <input value={band55Evidence.passiveVoice} onChange={(e) => setBand55Evidence((prev) => ({ ...prev, passiveVoice: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example, e.g. Bamboo plants are planted in spring." />
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band55Checklist.cohesiveDevices} onChange={(e) => setBand55Checklist((prev) => ({ ...prev, cohesiveDevices: e.target.checked }))} />
                  <span>Have you used basic cohesive devices, such as First, then, After that, Next or Finally?</span>
                </label>
                <input value={band55Evidence.cohesiveDevices} onChange={(e) => setBand55Evidence((prev) => ({ ...prev, cohesiveDevices: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example, e.g. After that, bamboo plants are cut into strips." />
              </div>
              <label className="flex gap-2 rounded-xl border bg-slate-50 p-3">
                <input type="checkbox" checked={band55Checklist.correctOrder} onChange={(e) => setBand55Checklist((prev) => ({ ...prev, correctOrder: e.target.checked }))} />
                <span>Have you described the main steps in the correct order?</span>
              </label>
            </div>
          )}
        </div>
      )}
      {level === "band6" && (
        <div className="mt-4 rounded-2xl border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-800">Before ChatGPT Check</p>
              <p className="mt-1 text-sm text-slate-600">Tick the boxes only if you have checked your paragraph carefully. For some items, copy one example from your paragraph.</p>
            </div>
            <button
              onClick={handleBand6SelfCheck}
              className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
            >
              Submit for Self-check
            </button>
          </div>

          {band6SelfCheckVisible && (
            <div className="mt-3 space-y-3 text-sm text-slate-700">
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band6Checklist.cohesiveDevices} onChange={(e) => setBand6Checklist((prev) => ({ ...prev, cohesiveDevices: e.target.checked }))} />
                  <span>Have you used cohesive devices from Practice 2, such as First, then, After that, Afterwards or Subsequently?</span>
                </label>
                <input value={band6Evidence.cohesiveDevices} onChange={(e) => setBand6Evidence((prev) => ({ ...prev, cohesiveDevices: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example, e.g. Afterwards, the juice is purified by a limestone filter." />
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band6Checklist.pronouns} onChange={(e) => setBand6Checklist((prev) => ({ ...prev, pronouns: e.target.checked }))} />
                  <span>Have you used pronouns such as it, they or them to avoid repeating the same nouns?</span>
                </label>
                <input value={band6Evidence.pronouns} onChange={(e) => setBand6Evidence((prev) => ({ ...prev, pronouns: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example, e.g. They are then crushed to make juice." />
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band6Checklist.structure} onChange={(e) => setBand6Checklist((prev) => ({ ...prev, structure: e.target.checked }))} />
                  <span>Have you used at least one sentence-combining structure from Practice 2, such as &quot;and then&quot;, &quot;before being done&quot; or &quot;after being done&quot;?</span>
                </label>
                <input value={band6Evidence.structure} onChange={(e) => setBand6Evidence((prev) => ({ ...prev, structure: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example, e.g. The fibres are softened before being spun into yarn." />
              </div>
            </div>
          )}
        </div>
      )}

      {level === "band65" && (
        <div className="mt-4 rounded-2xl border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-800">Before ChatGPT Check</p>
              <p className="mt-1 text-sm text-slate-600">Tick the boxes only if you have checked your paragraph carefully. For some items, copy one example from your paragraph.</p>
            </div>
            <button
              onClick={handleBand65SelfCheck}
              className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold"
            >
              Submit for Self-check
            </button>
          </div>

          {band65SelfCheckVisible && (
            <div className="mt-3 space-y-3 text-sm text-slate-700">
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band65Checklist.details} onChange={(e) => setBand65Checklist((prev) => ({ ...prev, details: e.target.checked }))} />
                  <span>Have you included useful diagram details, such as tools, machines, materials, locations or final examples?</span>
                </label>
                <input value={band65Evidence.details} onChange={(e) => setBand65Evidence((prev) => ({ ...prev, details: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example, e.g. ...by a limestone filter..." />
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band65Checklist.complexStructure} onChange={(e) => setBand65Checklist((prev) => ({ ...prev, complexStructure: e.target.checked }))} />
                  <span>Have you used at least one sentence-upgrade expression from Practice 1, such as &apos;, doing sth&apos;, &apos;which...&apos;, &apos;in order to...&apos;, or &apos;such as...&apos;?</span>
                </label>
                <input value={band65Evidence.practice1} onChange={(e) => setBand65Evidence((prev) => ({ ...prev, practice1: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example from Practice 1 expressions." />
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <label className="flex gap-2">
                  <input type="checkbox" checked={band65Checklist.stageLogic} onChange={(e) => setBand65Checklist((prev) => ({ ...prev, stageLogic: e.target.checked }))} />
                  <span>Have you used at least one cohesive structure from Practice 2, such as &apos;Once ... has/have been done, ...&apos;, &apos;after which&apos;, &apos;which is/are then done&apos;, or &apos;followed by...&apos;?</span>
                </label>
                <input value={band65Evidence.practice2} onChange={(e) => setBand65Evidence((prev) => ({ ...prev, practice2: e.target.value }))} className="mt-2 w-full rounded-xl border p-2" placeholder="Copy one example from Practice 2 structures." />
              </div>
            </div>
          )}
        </div>
      )}

      <textarea
        value={practiceState.p3Writing}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
          const value = e.target.value;
          setPracticeState((prev) => ({ ...prev, p3Writing: value, p3Submitted: false }));
          if (!p3TimerStarted && value.trim().length > 0) {
            setP3TimerStarted(true);
          }
          if (aiFeedback) setAiFeedback(null);
        }}
        className="h-56 w-full rounded-2xl border p-3"
        placeholder="Write your process paragraph here..."
      />
      <div className="mt-3 flex flex-wrap gap-3 text-sm text-slate-600">
        <span>Word count: <strong>{wordCount}</strong></span>
        <span>Target: <strong>{wordTargetRange} words</strong></span>
        {aiChecked && <span>ChatGPT check: <strong>{aiErrors.length === 0 ? "No language errors detected" : `${aiErrors.length} issue(s)`}</strong></span>}
      </div>
      {aiChecked && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-red-50 px-3 py-1 font-semibold text-red-700">Grammar: {aiGrammarCount}</span>
          <span className="rounded-full bg-yellow-50 px-3 py-1 font-semibold text-yellow-700">Lexis: {aiLexisCount}</span>
          <span className="rounded-full bg-purple-50 px-3 py-1 font-semibold text-purple-700">Spelling: {aiSpellingCount}</span>
          <span className="rounded-full bg-blue-50 px-3 py-1 font-semibold text-blue-700">Cohesion: {aiCohesionCount}</span>
          <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">Task: {aiTaskCount}</span>
        </div>
      )}

      <div className="mt-4 flex gap-2">
        <button
          onClick={getAIFeedback}
          disabled={aiLoading || !practiceState.p3Writing.trim() || wordCount < wordRequirement || (level === "band55" && !band55ChecklistComplete) || (level === "band6" && !band6ChecklistComplete) || (level === "band65" && !band65ChecklistComplete)}
          className={`rounded-xl px-3 py-2 text-sm font-semibold text-white ${aiLoading || !practiceState.p3Writing.trim() || wordCount < wordRequirement || (level === "band55" && !band55ChecklistComplete) || (level === "band6" && !band6ChecklistComplete) || (level === "band65" && !band65ChecklistComplete) ? "bg-slate-400 cursor-not-allowed" : "bg-purple-600 hover:bg-purple-700"}`}
        >
          {aiLoading ? "Checking..." : "ChatGPT Check"}
        </button>
        <button onClick={getWritingHint} className="rounded-xl border bg-white px-3 py-2 text-sm font-semibold">Hint</button>
      </div>
      {writingHint && <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">{writingHint}</div>}

      {aiChecked && aiErrors.length > 0 && (
        <div className="mt-4 rounded-2xl border bg-white p-4">
          <p className="font-bold text-slate-800">ChatGPT language error labels</p>
          <p className="mt-1 text-sm text-slate-600">Only error types are shown. No corrections are provided, so revise the paragraph by yourself and run ChatGPT Check again.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {aiErrors.map((error, index) => renderAIErrorMarker(error, index))}
          </div>
        </div>
      )}

      {aiChecked && aiErrors.length > 0 && (
        <div className="mt-4 rounded-2xl border border-yellow-200 bg-yellow-50 p-4 text-sm text-yellow-800">
          <p className="font-bold">Revise your paragraph</p>
          <p className="mt-1">
            ChatGPT has found some language issues. Please revise your paragraph by yourself,
            then run ChatGPT Check again. Corrections are not provided.
          </p>
        </div>
      )}

      {aiHasNoErrors && (
        <div className="mt-4 rounded-2xl border border-green-200 bg-green-50 p-4 text-sm font-semibold text-green-700">
          No language errors detected by AI. Complete the Final Reflection and click
          Submit Practice 3 to earn 5 points.
        </div>
      )}

      {aiHasNoErrors && (
        <div className="mt-5 rounded-2xl border bg-white p-4">
          <p className="font-semibold">Final Reflection</p>
          <p className="mt-1 text-sm text-slate-600">
            Complete the reflection after your paragraph has passed ChatGPT Check. Focus on
            what you checked, revised or improved.
          </p>

          <div className="mt-3 space-y-2">
            {practiceState.p3Reflection.map((item, i) => (
              <input
                key={i}
                value={item}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPracticeState((prev) => { const copy = [...prev.p3Reflection]; copy[i] = e.target.value; return { ...prev, p3Reflection: copy }; })}
                className="w-full rounded-xl border p-2"
                placeholder={finalReflectionQuestions[i]}
              />
            ))}
          </div>
        </div>
      )}

      {aiHasNoErrors && (
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={submitPractice3}
            disabled={earned.p3}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${
              earned.p3
                ? "cursor-not-allowed bg-slate-400"
                : "bg-green-600 hover:bg-green-700"
            }`}
          >
            {earned.p3 ? "Submitted + 5 points earned" : "Submit Practice 3"}
          </button>
        </div>
      )}
    </Card>
  );

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="rounded-2xl border bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div><p className="text-sm font-semibold uppercase tracking-wide text-blue-600">IELTS Academic Writing Task 1</p><h1 className="mt-1 text-3xl font-bold">Diagrams Writing Training System</h1></div>
            <div className="flex flex-wrap gap-3">
              <select value={processKey} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleProcessOrLevelChange(e.target.value, level)} className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold"><option value="bamboo">Bamboo fabric</option><option value="sugar">Sugar canes</option><option value="noodles">Instant noodles</option><option value="recycling">Recycling</option></select>
              <select value={level} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleProcessOrLevelChange(processKey, e.target.value)} className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold"><option value="band55">Band 5.5</option><option value="band6">Band 6</option><option value="band65">Band 6.5</option></select>
            </div>
          </div>
          <div className="mt-4 rounded-xl border bg-slate-50 p-4">
            <p className="font-semibold">{current.title}</p>
            <p className="text-sm text-slate-600">{current.task}</p>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${totalScore * 10}%` }} />
            </div>
            <p className="mt-2 text-lg font-bold text-blue-700">Score: {totalScore} / 10 - {achievement}</p>
            <div className="mt-3 rounded-xl border bg-white p-3 text-sm text-slate-700">
              <p className="mt-1">
                Bronze: 0-3 points. Silver: 4-9 points.
              </p>
              <p className="mt-1 text-slate-600">
                To reach Gold, complete all three practices.
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              <span
                className={`rounded-full px-3 py-1 font-semibold ${
                  earned.p1
                    ? "bg-green-50 text-green-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                Practice 1: {earned.p1 ? "+2 earned" : "2 points"}
              </span>

              <span
                className={`rounded-full px-3 py-1 font-semibold ${
                  earned.p2
                    ? "bg-green-50 text-green-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                Practice 2: {earned.p2 ? "+3 earned" : "3 points"}
              </span>

              <span
                className={`rounded-full px-3 py-1 font-semibold ${
                  earned.p3
                    ? "bg-green-50 text-green-700"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                Practice 3: {earned.p3 ? "+5 earned" : "5 points"}
              </span>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="rounded-2xl border bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-lg font-bold">Diagram</h2>
            <Image
              src={current.image}
              alt={current.title}
              width={600}
              height={400}
              priority
              className="w-full rounded-xl border object-contain"
              unoptimized
            />
          </div>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2" role="tablist">
              <Tab value="practice1" label="Practice 1" activePractice={activePractice} onSelect={setActivePractice} />
              <Tab value="practice2" label="Practice 2" activePractice={activePractice} onSelect={setActivePractice} />
              <Tab value="practice3" label="Practice 3" activePractice={activePractice} onSelect={setActivePractice} />
            </div>
            {activePractice === "practice1" && renderPractice1()}
            {activePractice === "practice2" && renderPractice2()}
            {activePractice === "practice3" && renderPractice3()}
          </div>
        </div>
      </div>
    </div>
  );
}
