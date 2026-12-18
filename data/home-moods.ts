import type art from "./home-art.json";

export type MainMoodFamily = "Sad" | "Fearful" | "Angry" | "Disgusted" | "Bad";

export const MAGNIFIC_CLOUDS: Record<MainMoodFamily, { src: keyof typeof art; alt: string }> = {
  Sad: { src: "moods/clouds/purple/cloud-sad", alt: "Sad Purple Cartoon Cloud" },
  Fearful: { src: "moods/clouds/purple/cloud-fearful", alt: "Fearful Purple Cartoon Cloud" },
  Angry: { src: "moods/clouds/purple/cloud-angry", alt: "Angry Purple Cartoon Cloud" },
  Disgusted: { src: "moods/clouds/purple/cloud-disgusted", alt: "Disgusted Purple Cartoon Cloud" },
  Bad: { src: "moods/clouds/purple/cloud-bad", alt: "Bad Purple Cartoon Cloud" },
};

export interface ThirdLayerFeeling {
  id: string;
  name: string;
  targetMood: string;
  actionTitle: string;
  actionDesc: string;
  iconSrc: keyof typeof art;
  chips: string[];
}

export interface MoodFamilyConfig {
  name: MainMoodFamily;
  label: string;
  feelings: ThirdLayerFeeling[];
}
export const MOOD_HIERARCHY: Record<MainMoodFamily, MoodFamilyConfig> = {
  Sad: {
    name: "Sad",
    label: "Sad",
    feelings: [
      { id: "lonely", name: "Lonely", targetMood: "Connected / Accepted", actionTitle: "60-second mood boost:", actionDesc: "Send a low-pressure message: “Thinking of you. Hope you’re okay.” No big explanation needed.", iconSrc: "moods/pairs/Sad_Lonely", chips: ["Isolated", "Abandoned"] },
      { id: "vulnerable", name: "Vulnerable", targetMood: "Protected & Safe", actionTitle: "60-sec Safe Haven Breath", actionDesc: "Place one hand on your chest, one on your belly. Breathe softly and remind yourself you are safe in this moment.", iconSrc: "moods/pairs/Sad_Vulnerable", chips: ["Victimised", "Fragile"] },
      { id: "despair", name: "Despair", targetMood: "Hopeful & Anchored", actionTitle: "60-sec Grounding Anchor", actionDesc: "Feel the solid floor under your feet. Take three slow breaths, anchoring yourself into the present.", iconSrc: "moods/pairs/Sad_Despair", chips: ["Grief", "Powerless"] },
      { id: "guilty", name: "Guilty", targetMood: "Forgiving & Light", actionTitle: "60-sec Compassionate Release", actionDesc: "Inhale gentleness, exhale self-blame. Acknowledge your humanity and give yourself grace.", iconSrc: "moods/pairs/Sad_Guilty", chips: ["Remorseful", "Ashamed"] },
      { id: "depressed", name: "Depressed", targetMood: "Uplifted & Gentle", actionTitle: "60-sec Gentle Sun Breath", actionDesc: "Turn your face toward the light. Take four slow, spacious breaths to invite warmth back into your body.", iconSrc: "moods/pairs/Sad_Depressed", chips: ["Unseen", "Empty"] },
      { id: "hurt", name: "Hurt", targetMood: "Healing & Tender", actionTitle: "60-sec Heart-Healing Breath", actionDesc: "Gently place your hand over your heart. Breathe softly into the tenderness for 60 seconds.", iconSrc: "moods/pairs/Sad_Hurt", chips: ["Embarrassed", "Disappointed"] },
    ],
  },
  Fearful: {
    name: "Fearful",
    label: "Fearful",
    feelings: [
      { id: "scared", name: "Scared", targetMood: "Safe & Grounded", actionTitle: "60-sec 5-4-3-2-1 Sensory Grounding", actionDesc: "Name 5 things you can see, 4 you can touch, 3 you hear, 2 you smell, 1 you taste.", iconSrc: "moods/pairs/Fearful_Scared", chips: ["Helpless", "Frightened"] },
      { id: "anxious", name: "Anxious", targetMood: "Centred & Calm", actionTitle: "60-sec Physiological Sigh", actionDesc: "Take two quick deep inhales through your nose, then one long slow exhale through your mouth.", iconSrc: "moods/pairs/Fearful_Anxious", chips: ["Concerned", "Worried"] },
      { id: "insecure", name: "Insecure", targetMood: "Confident & Rooted", actionTitle: "60-sec Posture Power Shift", actionDesc: "Roll shoulders back, lift chest, take three expansive deep breaths of self-assurance.", iconSrc: "moods/pairs/Fearful_Insecure", chips: ["Inadequate", "Inferior"] },
      { id: "weak", name: "Weak", targetMood: "Capable & Resilient", actionTitle: "60-sec Strength Recall", actionDesc: "Recall one hard thing you successfully overcame in the past. You are stronger than this moment.", iconSrc: "moods/pairs/Fearful_Weak", chips: ["Worthless", "Insignificant"] },
      { id: "rejected", name: "Rejected", targetMood: "Accepted & Valued", actionTitle: "60-sec Self-Validation Grounding", actionDesc: "Place both feet flat, inhale worthiness, and say: 'My value is intrinsic and unchanged.'", iconSrc: "moods/pairs/Fearful_Rejected", chips: ["Excluded", "Persecuted"] },
      { id: "threatened", name: "Threatened", targetMood: "Protected & Secure", actionTitle: "60-sec Boundary Visualization", actionDesc: "Visualize a warm, golden shield of calm safety surrounding your entire body.", iconSrc: "moods/pairs/Fearful_Threatened", chips: ["Nervous", "Exposed"] },
    ],
  },
  Angry: {
    name: "Angry",
    label: "Angry",
    feelings: [
      { id: "let_down", name: "Let down", targetMood: "Self-Sufficient & Free", actionTitle: "60-sec Expectation Release", actionDesc: "Inhale patience, exhale resentment. Focus only on what is within your personal control.", iconSrc: "moods/pairs/Angry_Let_down", chips: ["Betrayed", "Resentful"] },
      { id: "humiliated", name: "Humiliated", targetMood: "Dignified & Proud", actionTitle: "60-sec Inner Dignity Reset", actionDesc: "Stand tall. Your worth is never decided by external judgment or transient moments.", iconSrc: "moods/pairs/Angry_Humiliated", chips: ["Disrespected", "Ridiculed"] },
      { id: "bitter", name: "Bitter", targetMood: "Peaceful & Light", actionTitle: "60-sec Forgiveness Breath", actionDesc: "Bitterness hurts only you. Breathe out the poison, breathe in spacious freedom.", iconSrc: "moods/pairs/Angry_Bitter", chips: ["Indignant", "Violated"] },
      { id: "mad", name: "Mad", targetMood: "Cooled & Clear", actionTitle: "60-sec Ice-Water Palm Reset", actionDesc: "Clench your fists tight for 5 seconds, then release completely with a long cooling breath.", iconSrc: "moods/pairs/Angry_Mad", chips: ["Furious", "Jealous"] },
      { id: "aggressive", name: "Aggressive", targetMood: "Channelled & Calm", actionTitle: "60-sec Energy Discharge", actionDesc: "Step away. Shake out your hands and arms vigorously to discharge excess cortisol.", iconSrc: "moods/pairs/Angry_Aggressive", chips: ["Provoked", "Hostile"] },
      { id: "frustrated", name: "Frustrated", targetMood: "Patient & Focused", actionTitle: "60-sec Step-Back Pause", actionDesc: "Pause the task. Take 3 deep belly breaths and reframe: 'One single step at a time.'", iconSrc: "moods/pairs/Angry_Frustrated", chips: ["Infuriated", "Annoyed"] },
      { id: "distant", name: "Distant", targetMood: "Reconnected & Warm", actionTitle: "60-sec Warm Touch Check-in", actionDesc: "Rub palms together until warm, place over your eyes, and take a deep restoring breath.", iconSrc: "moods/pairs/Angry_Distant", chips: ["Withdrawn", "Numb"] },
      { id: "critical", name: "Critical", targetMood: "Appreciative & Kind", actionTitle: "60-sec 3-Gratitudes Shift", actionDesc: "Name 3 small things that went right today or 3 qualities you appreciate about yourself.", iconSrc: "moods/pairs/Angry_Critical", chips: ["Sceptical", "Dismissive"] },
    ],
  },
  Disgusted: {
    name: "Disgusted",
    label: "Disgusted",
    feelings: [
      { id: "disapproving", name: "Disapproving", targetMood: "Open & Neutral", actionTitle: "60-sec Perspective Expansion", actionDesc: "Inhale non-judgment. Allow others their journey while keeping your inner peace intact.", iconSrc: "moods/pairs/Disgusted_Disapproving", chips: ["Judgmental", "Condemned"] },
      { id: "uncomfortable", name: "Uncomfortable", targetMood: "At Ease & Grounded", actionTitle: "60-sec Gentle Reset Breath", actionDesc: "Take 3 calming breaths, releasing tension from your chest and shoulders.", iconSrc: "moods/pairs/Disgusted_Uncomfortable", chips: ["Appalled", "Revolted"] },
      { id: "awful", name: "Awful", targetMood: "Restored & Renewed", actionTitle: "60-sec Fresh Air Inhale", actionDesc: "Step outside or open a window. Take 5 deep breaths of crisp fresh air into your lungs.", iconSrc: "moods/pairs/Disgusted_Awful", chips: ["Nauseated", "Detestable"] },
      { id: "repelled", name: "Repelled", targetMood: "Clean & Anchored", actionTitle: "60-sec Boundary Affirmation", actionDesc: "Visualize clear boundaries. You choose what energy to allow into your personal space.", iconSrc: "moods/pairs/Disgusted_Repelled", chips: ["Horrified", "Hesitant"] },
    ],
  },
  Bad: {
    name: "Bad",
    label: "Bad",
    feelings: [
      { id: "tired", name: "Tired", targetMood: "Energized & Rested", actionTitle: "60-sec Energy Palm Warmth", actionDesc: "Gently close your eyes, take 4 slow breaths, and give yourself permission to rest guilt-free.", iconSrc: "moods/pairs/Bad_Tired", chips: ["Unfocused", "Sleepy"] },
      { id: "stressed", name: "Stressed", targetMood: "Decompressed", actionTitle: "60-sec Progressive Muscle Release", actionDesc: "Shrug shoulders to ears, hold 5s, drop them completely with a deep exhale.", iconSrc: "moods/pairs/Bad_Stressed", chips: ["Out of control", "Overwhelmed"] },
      { id: "busy", name: "Busy", targetMood: "Present & Simple", actionTitle: "60-sec Monotask Pause", actionDesc: "Stop multitasking right now. Focus 100% of your attention on the single breath in front of you.", iconSrc: "moods/pairs/Bad_Busy", chips: ["Rushed", "Pressured"] },
      { id: "bored", name: "Bored", targetMood: "Curious & Alive", actionTitle: "60-sec Curiosity Ignition", actionDesc: "Look around and notice 1 detail in your environment you have never paid attention to before.", iconSrc: "moods/pairs/Bad_Bored", chips: ["Apathetic", "Indifferent"] },
    ],
  },
};

export const MAIN_MOOD_FAMILIES: MainMoodFamily[] = [
  "Sad",
  "Fearful",
  "Angry",
  "Disgusted",
  "Bad",
];
