"use client";

import { browserMoodLiftTimezone, MOOD_LIFT_TIMEZONE_HEADER, moodLiftDate } from '@/lib/mood-lift-calendar';
import React, { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { notify } from "@/lib/toast";
import { invalidateUserActivity } from "@/lib/user-activity-client";
import { trackAnalyticsEvent } from "@/lib/analytics";
import styles from "./HeroSectionExact.module.css";
import { COUNSELOR_MOODS, CounselorPromptItem } from "@/data/moods";
import AdBanner from "@/components/AdBanner";
import art from "@/data/home-art.json";
import { MAGNIFIC_CLOUDS, MAIN_MOOD_FAMILIES, MOOD_HIERARCHY, type MainMoodFamily, type ThirdLayerFeeling } from "@/data/home-moods";

const DAILY_MOOD_LIFT_LIMIT_MESSAGE = "You've saved today's 3 Mood Lifts. You can still use the free MoodFlip tool. You can save more Mood Lifts tomorrow.";

interface HeroSectionExactProps {
  onFlipTriggered?: (mood: string, feelings: string) => void;
  aiData?: {
    reframingQuote?: string;
    actionTitle?: string;
    actionSteps?: string[];
    scienceInsight?: string;
  } | null;
  aiLoading?: boolean;
}

export default function HeroSectionExact({
  onFlipTriggered,
  aiData,
  aiLoading = false,
}: HeroSectionExactProps) {
  // State
  const [selectedMood, setSelectedMood] = useState<MainMoodFamily>("Sad");
  const [selectedFeelingId, setSelectedFeelingId] = useState<string>("lonely");
  const [selectedChip, setSelectedChip] = useState<string>("Isolated");
  const [isFlipping, setIsFlipping] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [saveModalMessage, setSaveModalMessage] = useState("");
  const [saveModalLinksToReport, setSaveModalLinksToReport] = useState(false);
  const [hasFlipped, setHasFlipped] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavedForCurrentFlip, setIsSavedForCurrentFlip] = useState(false);
  const [showAuthRequiredModal, setShowAuthRequiredModal] = useState(false);
  const [counselorMoods, setCounselorMoods] = useState<CounselorPromptItem[]>(COUNSELOR_MOODS);
  const [freeFlipCount, setFreeFlipCount] = useState<number>(0);
  const [actionRotationIndex, setActionRotationIndex] = useState<Record<string, number>>({});
  const [showSecondVisitPopup, setShowSecondVisitPopup] = useState(false);
  const [dailyCheckInCount, setDailyCheckInCount] = useState(0);
  const [day2Reminder, setDay2Reminder] = useState<string>("");
  const saveModalCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!saveModalMessage) return;

    const previousOverflow = document.body.style.overflow;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSaveModalMessage("");
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleEscape);
    saveModalCloseRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleEscape);
    };
  }, [saveModalMessage]);

  const calendarTimezone = useRef<string | null>(null);

  useEffect(() => {
    let previousDate = moodLiftDate(calendarTimezone.current || browserMoodLiftTimezone());
    const checkRollover = () => {
      const date = moodLiftDate(calendarTimezone.current || browserMoodLiftTimezone());
      if (date === previousDate) return;
      previousDate = date;
      const dailyData = JSON.parse(localStorage.getItem("moodflip_daily_checkins") || "{}");
      setDailyCheckInCount(Number(dailyData[date]) || 0);
      setIsSavedForCurrentFlip(false);
      setSaveModalMessage("");
    };
    const timer = setInterval(checkRollover, 30_000);
    window.addEventListener("focus", checkRollover);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", checkRollover);
    };
  }, []);

  // Synchronize today's saved count and history from the database whenever the
  // page loads or the authenticated session changes. Local storage is only a
  // cache and must not remain authoritative after a database-side deletion.
  useEffect(() => {
    let active = true;

    const syncSavedMoodLifts = async (accessToken?: string) => {
      if (!accessToken) {
        if (active) setDailyCheckInCount(0);
        return;
      }

      try {
        const response = await fetch("/api/user/activity", {
          headers: { Authorization: `Bearer ${accessToken}`, [MOOD_LIFT_TIMEZONE_HEADER]: browserMoodLiftTimezone() },
          cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok || !result.success || !result.reportProgress || !Array.isArray(result.checkins)) {
          throw new Error(result.error || "Unable to refresh saved Mood Lifts.");
        }

        if (!active) return;
        calendarTimezone.current = result.reportProgress.timezone;
        const today = result.reportProgress.date;
        const databaseDailyCount = Number(result.reportProgress.dailyCount) || 0;
        const dailyData = JSON.parse(localStorage.getItem("moodflip_daily_checkins") || "{}");
        dailyData[today] = databaseDailyCount;
        localStorage.setItem("moodflip_daily_checkins", JSON.stringify(dailyData));
        localStorage.setItem("moodflip_checkin_history", JSON.stringify(result.checkins));
        setDailyCheckInCount(databaseDailyCount);
      } catch (error) {
        console.error("Unable to synchronize saved Mood Lifts from the database:", error);
        if (active) setDailyCheckInCount(0);
      }
    };

    void supabase.auth.getSession().then(({ data }) => {
      void syncSavedMoodLifts(data.session?.access_token);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncSavedMoodLifts(session?.access_token);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Outcome state that ONLY updates when user clicks "LIFT my MOOD" (or on initial load / reset)
  const [flippedOutcome, setFlippedOutcome] = useState<{
    targetMood: string;
    actionTitle: string;
    actionDesc: string;
  }>({
    targetMood: "Connected / Accepted",
    actionTitle: "60-second mood boost:",
    actionDesc: "Send a low-pressure message: “Thinking of you. Hope you’re okay.” No big explanation needed."
  });

  // Global Ads Setting State (controlled by Admin Panel - disabled globally by default)
  const [adsEnabled, setAdsEnabled] = useState<boolean>(false);
  const [popupSettings, setPopupSettings] = useState({
    enabled: true,
    targetAudience: "unregistered",
    frequencyHours: 12,
    maxDailyLimit: 2,
    showDelaySeconds: 4,
    // Spec §16 Popup #8 — exact wording
    modalTitle: "Save your MoodFlips?",
    modalDescription: "Create a free profile to save your moods, actions, and progress toward your 7-Day MoodFlip Report.",
    buttonText: "Create Free Profile",
    buttonLink: "/register",
    showMaybeLater: true,
  });
  const [mobileActiveView, setMobileActiveView] = useState<"input" | "outcome">("input");
  const outcomeRef = useRef<HTMLDivElement>(null);

  // Load and subscribe to Admin Ads toggle
  useEffect(() => {
    const checkAds = () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("moodflip_ads_settings");
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (typeof parsed.globalEnabled === "boolean") {
              setAdsEnabled(parsed.globalEnabled);
              return;
            }
          } catch (e) {}
        }
        setAdsEnabled(false);
      }
    };

    checkAds();
    window.addEventListener("moodflip_ads_updated", checkAds);
    window.addEventListener("storage", checkAds);
    return () => {
      window.removeEventListener("moodflip_ads_updated", checkAds);
      window.removeEventListener("storage", checkAds);
    };
  }, []);

  // Sync Mood Library from localStorage if updated by Admin (with version check for ChatGPT 2026 prompts)
  const syncMoodLibrary = () => {
    if (typeof window !== "undefined") {
      const PROMPTS_VERSION = "2026-09-28-chatgpt-prompts-v1";
      const cachedVersion = localStorage.getItem("moodflip_prompts_version");
      if (cachedVersion !== PROMPTS_VERSION) {
        localStorage.removeItem("moodflip_counselor_moods");
        localStorage.setItem("moodflip_prompts_version", PROMPTS_VERSION);
        setCounselorMoods(COUNSELOR_MOODS);
        return;
      }
      const stored = localStorage.getItem("moodflip_counselor_moods");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCounselorMoods(parsed);
          }
        } catch (e) {}
      }
    }
  };

  useEffect(() => {
    syncMoodLibrary();
    if (typeof window !== "undefined") {
      const savedCount = parseInt(localStorage.getItem("moodflip_free_flip_count") || "0", 10);
      setFreeFlipCount(savedCount);

      // Load live Admin Popup Settings
      let currentPopupConfig = popupSettings;
      const savedPopupCfg = localStorage.getItem("moodflip_popup_settings");
      if (savedPopupCfg) {
        try {
          currentPopupConfig = { ...popupSettings, ...JSON.parse(savedPopupCfg) };
          setPopupSettings(currentPopupConfig);
        } catch (e) {}
      }

      // ── Admin-Controlled Profile Invitation Popup ──
      // Joy's Revision P587-P590: "I do not want any popups when I open MoodFlip!"
      // Track site visits for analytics, but NEVER auto-popup on initial page load / open.
      const visitCountRaw = localStorage.getItem('moodflip_site_visit_count');
      const visitCount = visitCountRaw ? parseInt(visitCountRaw, 10) : 0;
      localStorage.setItem('moodflip_site_visit_count', String(visitCount + 1));
      setShowSecondVisitPopup(false);

      // ── Section 8: Load saved action rotation indexes ──
      try {
        const savedRotations = localStorage.getItem("moodflip_action_rotations");
        if (savedRotations) {
          setActionRotationIndex(JSON.parse(savedRotations));
        }
      } catch (e) {}

    }

    const handlePopupSettingsUpdate = () => {
      if (typeof window !== "undefined") {
        const savedPopupCfg = localStorage.getItem("moodflip_popup_settings");
        if (savedPopupCfg) {
          try { setPopupSettings(prev => ({ ...prev, ...JSON.parse(savedPopupCfg) })); } catch (e) {}
        }
      }
    };

    window.addEventListener("moodflip_popup_settings_updated", handlePopupSettingsUpdate);
    window.addEventListener("storage", handlePopupSettingsUpdate);
    return () => {
      window.removeEventListener("moodflip_popup_settings_updated", handlePopupSettingsUpdate);
      window.removeEventListener("storage", handlePopupSettingsUpdate);
    };
  }, []);

  // Update outcome when AI data arrives after flip
  useEffect(() => {
    if (aiData?.actionTitle || aiData?.reframingQuote) {
      setFlippedOutcome(prev => ({
        targetMood: aiData.reframingQuote ? (activeFeeling.targetMood || prev.targetMood) : prev.targetMood,
        actionTitle: aiData.actionTitle || prev.actionTitle,
        actionDesc: (aiData.actionSteps && aiData.actionSteps.length > 0) ? aiData.actionSteps.join(" ") : prev.actionDesc
      }));
    }
  }, [aiData]);

  // Timer countdown
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isTimerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev - 1);
      }, 1000);
    } else if (timerSeconds === 0) {
      setIsTimerRunning(false);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, timerSeconds]);

  // Derived Active Config
  const activeMoodConfig = MOOD_HIERARCHY[selectedMood];
  const activeFeeling =
    activeMoodConfig.feelings.find((f) => f.id === selectedFeelingId) ||
    activeMoodConfig.feelings[0];

  // Match with Counselor Library
  const findMatchingLibraryMood = (): CounselorPromptItem | undefined => {
    const exactNameMatch = counselorMoods.find(
      (m) =>
        m.name.toLowerCase() === activeFeeling.name.toLowerCase() ||
        m.name.toLowerCase() === selectedChip.toLowerCase()
    );
    if (exactNameMatch) return exactNameMatch;

    const feelingTagMatch = counselorMoods.find((m) =>
      m.feelings?.some(
        (f) =>
          f.toLowerCase() === activeFeeling.name.toLowerCase() ||
          f.toLowerCase() === selectedChip.toLowerCase()
      )
    );
    if (feelingTagMatch) return feelingTagMatch;

    return counselorMoods.find((m) => m.category === selectedMood);
  };

  const matchedLibraryMood = findMatchingLibraryMood();

  // Handlers
  const handleMoodSelect = (mood: MainMoodFamily) => {
    setSelectedMood(mood);
    const newFeelings = MOOD_HIERARCHY[mood].feelings;
    if (newFeelings.length > 0) {
      setSelectedFeelingId(newFeelings[0].id);
      setSelectedChip(newFeelings[0].chips[0] || newFeelings[0].name);
    }
  };

  const handleFeelingSelect = (feeling: ThirdLayerFeeling) => {
    setSelectedFeelingId(feeling.id);
    if (feeling.chips && feeling.chips.length > 0) {
      setSelectedChip(feeling.chips[0]);
    }
  };

  const handleChipSelect = (chip: string) => {
    setSelectedChip(chip);
  };

  const handleSaveToProfile = async () => {
    if (typeof window === "undefined") return;
    if (isSaving) return; // Prevent double-click

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setShowAuthRequiredModal(true);
      return;
    }

    // ── Spec v4: Enforce max 3 saved check-ins per calendar day ──
    const dailyData = JSON.parse(localStorage.getItem("moodflip_daily_checkins") || "{}");

    setIsSaving(true);

    try {
      const response = await fetch("/api/user/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, [MOOD_LIFT_TIMEZONE_HEADER]: browserMoodLiftTimezone() },
        body: JSON.stringify({
          checkin: {
            mood: selectedMood,
            feeling: `${activeFeeling.name} (${selectedChip})`,
            target_mood: displayedTransformedMood,
            action_title: displayedActionTitle,
            action_desc: displayedActionDesc,
          }
        })
      });
      const result = await response.json();
      if (result.reportProgress?.timezone) calendarTimezone.current = result.reportProgress.timezone;
      const today = result.reportProgress?.date || moodLiftDate(calendarTimezone.current || browserMoodLiftTimezone());

      // The server remains authoritative in case this browser's saved count is
      // stale (for example, when Mood Lifts were saved on another device).
      if (response.status === 409) {
        const limitCount = Number(result.dailyCount) || 3;
        dailyData[today] = limitCount;
        localStorage.setItem("moodflip_daily_checkins", JSON.stringify(dailyData));
        setDailyCheckInCount(limitCount);
        notify.info(DAILY_MOOD_LIFT_LIMIT_MESSAGE);
        return;
      }

      if (!response.ok || !result.success || !result.checkin || !result.reportProgress) {
        throw new Error(result.error || "Your Mood Lift could not be saved. Please try again.");
      }
      trackAnalyticsEvent('mood_lift_saved');
      invalidateUserActivity();

      // Cache only a database-confirmed record. This keeps reports available
      // offline without claiming that an unsuccessful server request was saved.
      const existingRaw = JSON.parse(localStorage.getItem("moodflip_checkin_history") || "[]");
      const existing = Array.isArray(existingRaw) ? existingRaw : [];
      const updated = [
        result.checkin,
        ...existing.filter((item: { id?: string }) => item.id !== result.checkin.id),
      ].slice(0, 100);
      localStorage.setItem("moodflip_checkin_history", JSON.stringify(updated));

      const newCount = Number(result.dailyCount) || 1;
      dailyData[today] = newCount;
      localStorage.setItem("moodflip_daily_checkins", JSON.stringify(dailyData));
      setDailyCheckInCount(newCount);

      // The backend derives both values from saved database records. Multiple
      // Mood Lifts on one date therefore advance the daily count but not days.
      const qualifyingDays = Number(result.reportProgress.qualifyingDays) || 0;
      const daysSaved = Math.min(qualifyingDays, 7);
      const totalSaved = Number(result.reportProgress.totalCount) || 0;
      const reachedSixDayMilestone = qualifyingDays === 6 && newCount === 1;
      const reachedSevenDayMilestone = qualifyingDays === 7 && newCount === 1;

      // Spec §16 Popup #3: Progress message after saving a Mood Flip
      let progressNote = `Saved.\n\nToday's Mood Lifts: [${newCount}/3]\n\n7-Day Report progress: Day [${daysSaved}] of 7`;

      if (totalSaved === 1) {
        // Spec §16 Popup #1: After first saved Mood Flipping
        progressNote = "Your first Mood Lift is saved.\n\nYou can save up to 3 Mood Lifts per day. After 7 days, you’ll be able to download your personalised 7-Day MoodFlip Report.";
      } else if (reachedSixDayMilestone) {
        progressNote = "You’re almost there — 6 of 7 qualifying days complete.\n\nTo unlock your report, save at least one Mood Lift on one more calendar day. Extra saves today won’t add another qualifying day. Days do not need to be consecutive.";
      } else if (reachedSevenDayMilestone) {
        // Spec §16 Popup #5: 7-day report ready
        progressNote = "Your 7-Day MoodFlip Report is ready.\n\nDownload your personalised report with your saved moods, positive moods, 60-second actions, and mood pattern summary.";
      } else if (result.showDailyReminder && qualifyingDays < 6) {
        // The specification leaves the trigger open. Show this only after a
        // successful save. The backend claims it once per user and calendar day.
        setDay2Reminder("You're building your 7-Day MoodFlip Report. Save up to 3 Mood Lifts per day. Your personalised report will be available after 7 qualifying days at the fixed price shown for your selected currency.");
      }

      const shouldShowSaveModal = totalSaved === 1 || reachedSixDayMilestone || reachedSevenDayMilestone;

      if (shouldShowSaveModal) {
        setSaveModalMessage(progressNote);
        setSaveModalLinksToReport(reachedSevenDayMilestone);
        notify.success("Your Mood Lift has been saved successfully.");
      } else {
        setSaveModalMessage("");
        setSaveModalLinksToReport(false);
        notify.success(progressNote.replace(/\n+/g, " "), { duration: 7000 });
      }
      setIsSavedForCurrentFlip(true);
    } catch (error) {
      notify.error(error instanceof Error ? error.message : "Your Mood Lift could not be saved. Please try again.");
      setIsSavedForCurrentFlip(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleFlip = () => {
    trackAnalyticsEvent('mood_lift');
    syncMoodLibrary();

    setHasFlipped(true);
    setIsSavedForCurrentFlip(false); // Reset button back to purple '💾 Save My Profile' for the new flip
    setIsFlipping(true);
    setTimerSeconds(60);
    setIsTimerRunning(false);

    // Get current mood identifier and rotating action from live Counselor library
    const currentMoodKey = matchedLibraryMood?.id || activeFeeling.id || selectedMood;
    const availableActions = matchedLibraryMood?.actions && matchedLibraryMood.actions.length > 0 
      ? matchedLibraryMood.actions 
      : (matchedLibraryMood?.actionDesc ? [matchedLibraryMood.actionDesc] : (activeFeeling.actionDesc ? [activeFeeling.actionDesc] : []));

    const currentIndex = actionRotationIndex[currentMoodKey] || 0;
    const chosenAction = availableActions.length > 0 
      ? availableActions[currentIndex % availableActions.length]
      : "Breathe in for 4, breathe out for 6. Repeat 6 times while relaxing your jaw and shoulders.";

    // Advance rotation index for subsequent flips (persisted to localStorage)
    if (availableActions.length > 1) {
      const nextIndex = (currentIndex + 1) % availableActions.length;
      setActionRotationIndex(prev => {
        const nextState = {
          ...prev,
          [currentMoodKey]: nextIndex
        };
        try {
          localStorage.setItem("moodflip_action_rotations", JSON.stringify(nextState));
        } catch (e) {}
        return nextState;
      });
    }

    // Compute and update outcome prioritizing Google Sheet synced library
    const newTargetMood =
      matchedLibraryMood?.target || activeFeeling.targetMood || "Peaceful";
    const newActionTitle =
      matchedLibraryMood?.actionTitle ||
      activeFeeling.actionTitle ||
      "60-sec action to get to a peaceful mood";

    setFlippedOutcome({
      targetMood: newTargetMood,
      actionTitle: newActionTitle,
      actionDesc: chosenAction,
    });

    if (onFlipTriggered) {
      onFlipTriggered(selectedMood, `${activeFeeling.name} (${selectedChip})`);
    }

    setMobileActiveView("outcome");

    setTimeout(() => {
      setIsFlipping(false);
    }, 600);
  };

  // Outcome texts rendered on right panel (only changes when user flips)
  const displayedTransformedMood = flippedOutcome.targetMood;
  const displayedActionTitle = flippedOutcome.actionTitle;
  const displayedActionDesc = flippedOutcome.actionDesc;

  return (
    <section className={styles.heroWrapper} id="hero-section">

      {/* ── Spec §16 Popup #2: Daily reminder from 2nd saved day onward ── */}
      {day2Reminder && (
        <div style={{
          maxWidth: 900,
          margin: "0 auto 16px auto",
          background: "#F2ECFB",
          border: "1px solid #D8C7F0",
          borderRadius: 16,
          padding: "12px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          color: "#3D2D5E",
          fontSize: 13.5,
          lineHeight: 1.45,
          fontWeight: 600,
          boxShadow: "0 2px 10px rgba(116, 100, 172, 0.08)"
        }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 18 }}>🌱</span>
            {day2Reminder}
          </span>
          <button
            type="button"
            onClick={() => setDay2Reminder("")}
            style={{
              background: "none",
              border: "none",
              fontSize: 18,
              cursor: "pointer",
              color: "#7666AB",
              padding: "2px 6px",
              lineHeight: 1,
              flexShrink: 0
            }}
            aria-label="Dismiss reminder"
          >×</button>
        </div>
      )}

      {/* ── MAIN WORKSPACE CONTAINER ── */}
      <div className={styles.workspaceRow}>

        {/* ── CENTRAL APP CARD ── */}
        <div className={styles.mainCard}>

          {/* Mobile Tab Switcher (Visible on Mobile only - Allows instant switch without scrolling) */}
          <div className={styles.mobileHeroToggle}>
            <button
              type="button"
              className={`${styles.mobileHeroTab} ${mobileActiveView === "input" ? styles.mobileHeroTabActive : ""}`}
              onClick={() => setMobileActiveView("input")}
            >
              <span>☁️</span> 1. Select Mood
            </button>
            <button
              type="button"
              className={`${styles.mobileHeroTab} ${mobileActiveView === "outcome" ? styles.mobileHeroTabActive : ""}`}
              onClick={() => setMobileActiveView("outcome")}
            >
              <span>🌅</span> 2. Result &amp; Action ✨
            </button>
          </div>

          {/* 1. LEFT COLUMN: 3-Step Guide (Aligned with Layer 1, Layer 2, Layer 3) */}
          <div className={`${styles.leftStepsCol} ${mobileActiveView === "outcome" ? styles.mobileHiddenOnOutcome : ""}`}>
            <div className={styles.mobileStepsRow}>
              {/* Step 1: Aligned with Clouds */}
              <div className={`${styles.stepBox} ${styles.stepBox1}`}>
                <div className={styles.stepBadge}>Step 1</div>
                <div className={styles.stepTitle}>
                  How are you feeling?
                </div>
                <div className={styles.stepperConnector}>
                  <div className={styles.stepperLine} />
                  <svg className={styles.stepperArrow} width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M6 1.5V10.5M6 10.5L2.5 7M6 10.5L9.5 7" stroke="#7464AC" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
              </div>

              {/* Step 2: Aligned with Feeling Cards */}
              <div className={`${styles.stepBox} ${styles.stepBox2}`}>
                <div className={styles.stepBadge}>Step 2</div>
                <div className={styles.stepTitle}>
                  Which feeling fits best?
                </div>
                <div className={styles.stepperConnector}>
                  <div className={styles.stepperLine} />
                  <svg className={styles.stepperArrow} width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M6 1.5V10.5M6 10.5L2.5 7M6 10.5L9.5 7" stroke="#7464AC" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
              </div>

              {/* Step 3: Aligned directly with Chips Row */}
              <div className={`${styles.stepBox} ${styles.stepBox3}`}>
                <div className={styles.stepBadge}>Step 3</div>
                <div className={styles.stepTitle}>
                  Be more specific.
                </div>
              </div>
            </div>
          </div>

          {/* 2. MIDDLE COLUMN: Interactive Mood Tool */}
          <div className={`${styles.centerMoodCol} ${mobileActiveView === "outcome" ? styles.mobileHiddenOnOutcome : ""}`}>

            {/* LAYER 1: 5 Clouds Row */}
            <div className={styles.cloudRow} role="group" aria-label="1. Choose Main Mood Cloud">
              {MAIN_MOOD_FAMILIES.map((mood) => {
                const isSelected = selectedMood === mood;
                return (
                  <button
                    key={mood}
                    type="button"
                    className={`${styles.cloudBtn} ${isSelected ? styles.cloudBtnActive : ""}`}
                    onClick={() => handleMoodSelect(mood)}
                    aria-pressed={isSelected}
                  >
                    <div className={styles.cloudSvgWrap}>
                      <img
                        {...art[MAGNIFIC_CLOUDS[mood].src]}
                        alt={MAGNIFIC_CLOUDS[mood].alt}
                        className={styles.magnificCloudImg}
                        loading="eager"
                      />
                    </div>
                    <span className={styles.cloudName}>
                      {mood}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* LAYER 2: Grid of Feeling Cards (3 cols for 6, 4 cols for 4 or 8) */}
            <div
              className={`${styles.feelingsGrid} ${
                activeMoodConfig.feelings.length === 6
                  ? styles.feelingsGrid6
                  : activeMoodConfig.feelings.length === 4
                  ? styles.feelingsGrid4
                  : styles.feelingsGrid8
              }`}
              role="group"
              aria-label="2. Choose Specific Feeling Card"
            >
              {activeMoodConfig.feelings.map((feeling) => {
                const isSelected = selectedFeelingId === feeling.id;
                return (
                  <button
                    key={feeling.id}
                    type="button"
                    className={`${styles.feelingCard} ${isSelected ? styles.feelingCardActive : ""}`}
                    onClick={() => handleFeelingSelect(feeling)}
                    aria-pressed={isSelected}
                  >
                    <div className={styles.feelingIconWrap}>
                      <img {...art[feeling.iconSrc]} alt="" className={styles.feelingIconImg} />
                    </div>
                    <span className={styles.feelingName}>{feeling.name}</span>
                  </button>
                );
              })}
            </div>

            {/* LAYER 3: Specific Feeling Chips Enclosed Box */}
            <div className={styles.chipsBoxContainer}>
              <div className={styles.chipsRow} role="radiogroup" aria-label="3. Pick Exact Specific Feeling Chip">
                {activeFeeling.chips.map((chip) => {
                  const isSelected = selectedChip === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      className={`${styles.chipPill} ${isSelected ? styles.chipPillActive : ""}`}
                      onClick={() => handleChipSelect(chip)}
                      role="radio"
                      aria-checked={isSelected}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Divider Hearts Top and Bottom */}
          <div className={styles.dividerHeartTop}>♡</div>
          <div className={styles.dividerHeartBottom}>♡</div>

          {/* 3. CENTER OVERLAPPING LIFT my MOOD ARROW BUTTON (Joy's original glossy design, updated text) */}
          <button
            type="button"
            className={`${styles.flipMoodArrowBtn} ${isFlipping ? styles.flipMoodArrowFlipping : ""} ${mobileActiveView === "outcome" ? styles.mobileHiddenOnOutcome : ""}`}
            onClick={handleFlip}
            disabled={aiLoading}
            aria-label="LIFT my MOOD"
          >
            <img
              {...art["flip-my-mood-arrow"]}
              alt="LIFT my MOOD"
              className={styles.flipMoodArrowImg}
            />
            {/* Reuse the cached artwork for the enlarged script lettering. */}
            <img
              {...art["flip-my-mood-arrow"]}
              alt=""
              aria-hidden="true"
              className={styles.arrowMy}
            />
          </button>

          {/* 4. RIGHT COLUMN: Outcome Display & Action Card */}
          <div className={`${styles.rightOutcomeCol} ${mobileActiveView === "input" ? styles.mobileHiddenOnInput : ""}`} ref={outcomeRef} id="outcome-panel">
            {/* Sunrise Landscape Art Background using user-provided artwork */}
            <div className={styles.sunburstBg} aria-hidden="true">
              <img
                {...art["sunrise-artwork"]}
                alt="Sunrise Artwork"
                className={styles.sunriseArtworkImg}
              />
            </div>

            {/* Outcome Header */}
            <div className={styles.outcomeTopHeader}>
              <div className={styles.sunTopHeart}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#E66A6A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
              </div>
              <div className={styles.outcomeSubtitle}>Your positive mood:</div>
              <h2 className={styles.outcomeMoodHeading}>
                {displayedTransformedMood.includes(" & ") ? (
                  <>
                    <span className={styles.headingLine1}>
                      {displayedTransformedMood.split(" & ")[0]} &amp;
                    </span>
                    <span className={styles.headingLine2}>
                      {displayedTransformedMood.split(" & ")[1]}
                      <span className={styles.headingLeafBranch}>
                        <img
                          {...art["action-botanical-branch"]} fetchPriority="low"
                          alt="Leaf Branch"
                          className={styles.headingLeafImg}
                        />
                      </span>
                    </span>
                  </>
                ) : (
                  <span className={styles.headingLine1}>
                    {displayedTransformedMood}
                    <span className={styles.headingLeafBranch}>
                      <img
                        {...art["action-botanical-branch"]} fetchPriority="low"
                        alt="Leaf Branch"
                        className={styles.headingLeafImg}
                      />
                    </span>
                  </span>
                )}
              </h2>

              {/* Sub-divider line with delicate center heart */}
              <div className={styles.outcomeUnderlineHeart}>
                <span className={styles.outcomeDividerLine} />
                <span className={styles.outcomeDividerHeart}>♡</span>
                <span className={styles.outcomeDividerLine} />
              </div>
            </div>

            {/* 60-Second Action Floating Card (Exact Clone from Reference) */}
            <div className={`${styles.actionFloatingCard} ${isFlipping ? styles.actionCardFlipping : ""}`}>
              <div className={styles.actionCardInner}>
                {/* Left: User-provided Zen Mascot PNG (ChatGPT Image 07_48_59 PM) */}
                <div className={styles.actionZenBadge}>
                  <img
                    {...art["zen-mascot-orb"]}
                    alt="Zen Mascot"
                    className={styles.zenMascotImg}
                  />
                </div>

                <div className={styles.actionCardText}>
                  <div className={styles.actionCardTitle}>60-second mood boost:</div>
                  
                  {/* Subtle divider with centered tiny heart */}
                  <div className={styles.actionHeartDivider}>
                    <span className={styles.actionHeartLine} />
                    <span className={styles.actionSmallHeart}>♡</span>
                    <span className={styles.actionHeartLine} />
                  </div>

                  <p className={styles.actionCardDesc}>{displayedActionDesc}</p>
                </div>

                {/* Right: User-provided Botanical Branch PNG (ChatGPT Image 07_48_49 PM) */}
                <div className={styles.actionCardBotanical}>
                  <img
                    {...art["action-botanical-branch"]} fetchPriority="low"
                    alt="Botanical Leaf Branch"
                    className={styles.botanicalBranchImg}
                  />
                </div>
              </div>
            </div>

            {/* Tablet and mobile in-card ad space */}
            <div className={styles.tabletInCardAdSpace} aria-label="Advertisement space">
              {adsEnabled && <AdBanner placement="planPageAd" />}
            </div>

            {/* ── #20: SAVE my Mood Lift button (P274-P279: Hidden on first load, shown only after clicking LIFT my MOOD) ── */}
            {hasFlipped && (
              <div className={styles.saveControls} style={{
                position: "relative",
                zIndex: 10,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 6,
                marginTop: 10,
              }}>
                <button
                  type="button"
                  onClick={handleSaveToProfile}
                  disabled={isSaving}
                  style={{
                    background: isSavedForCurrentFlip
                      ? "linear-gradient(135deg, #52A078 0%, #68B88E 100%)"
                      : "linear-gradient(135deg, #7E6BB0 0%, #9C7EC2 100%)",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: 24,
                    padding: "9px 28px",
                    fontSize: 13.5,
                    fontWeight: 700,
                    cursor: isSaving ? "not-allowed" : "pointer",
                    letterSpacing: 0.2,
                    boxShadow: isSavedForCurrentFlip
                      ? "0 4px 14px rgba(82, 160, 120, 0.3)"
                      : "0 4px 14px rgba(116, 100, 172, 0.28)",
                    transition: "all 0.25s ease",
                    opacity: isSaving ? 0.75 : 1,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                  }}
                  onMouseOver={(e) => { if (!isSaving) e.currentTarget.style.transform = "scale(1.03)"; }}
                  onMouseOut={(e) => { e.currentTarget.style.transform = "scale(1)"; }}
                  aria-label="Save this Mood Lift to your profile"
                >
                  {isSaving ? (
                    "⏳ Saving..."
                  ) : isSavedForCurrentFlip ? (
                    "✓ Saved!"
                  ) : (
                    "SAVE my Mood Lift"
                  )}
                </button>

                <div style={{ fontSize: 10.5, color: "#8C7EA5", textAlign: "center", maxWidth: 220, fontWeight: 600 }}>
                  {dailyCheckInCount}/3 Mood Lifts saved today
                </div>
              </div>
            )}

            {/* Mobile-Only Switch Back Action Button (Zero Scrolling Needed) */}
            <div className={styles.mobileOutcomeActionsBar}>
              <button
                type="button"
                className={styles.mobileBackToMoodBtn}
                onClick={() => setMobileActiveView("input")}
              >
                <span>🔄</span> Flip Another Mood / Change Selection
              </button>
            </div>
          </div>
        </div>

        {/* ── DESKTOP RIGHT AD SPACE (Skyscraper slot per Spec & Audit) ── */}
        <aside className={styles.desktopRightAdSpace} aria-label="Advertisement">
          {adsEnabled && <AdBanner placement="sidebarAd" />}
        </aside>

      </div>

      {/* ── BOTTOM RESPONSIVE BANNER (Before supportive strip and footer per Spec & Audit) ── */}
      <div className={styles.bottomBannerAdSpace} aria-label="Advertisement">
        {adsEnabled && <AdBanner placement="footerBanner" />}
      </div>

      {/* ── MOTIVATIONAL BAR (Exact Sketch Match) ── */}
      <div className={styles.bottomMotivationalBar}>
        <div className={styles.motivationalItem}>
          <span className={styles.motivationalIconCircle}>
            <img
              {...art["motivational-hands-heart"]} loading="lazy" decoding="async" fetchPriority="low"
              alt="Hands Holding Heart"
              className={styles.motivationalOrbImg}
            />
          </span>
          <div className={styles.motivationalText}>
            <span className={styles.motivationalTitle}>Small shifts can change how you feel.</span>
            <span className={styles.motivationalSub}>You've got this.</span>
          </div>
        </div>

        <div className={styles.motivationalCenterHeart}>
          <svg width="24" height="56" viewBox="0 0 24 56" fill="none" xmlns="http://www.w3.org/2000/svg" className={styles.desktopHeartSvg}>
            {/* Top Dotted Line */}
            <line x1="12" y1="2" x2="12" y2="18" stroke="#DACFE0" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 5" />
            {/* Center Peach Heart */}
            <path d="M12 35.5l-1.45-1.32C5.4 29.36 2 26.28 2 22.5 2 19.42 4.42 17 7.5 17c1.74 0 3.41.81 4.5 2.09C13.09 17.81 14.76 17 16.5 17 19.58 17 22 19.42 22 22.5c0 3.78-3.4 6.86-8.55 11.68L12 35.5z" fill="none" stroke="#EAA492" strokeWidth="1.8" />
            {/* Bottom Dotted Line */}
            <line x1="12" y1="38" x2="12" y2="54" stroke="#DACFE0" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 5" />
          </svg>
          <span className={styles.mobileMotivationalHeart}>♡</span>
        </div>

        <div className={styles.motivationalItem}>
          <span className={styles.motivationalIconCircle}>
            <img
              {...art["motivational-leaves-orb"]} loading="lazy" decoding="async" fetchPriority="low"
              alt="Leaves in Orb"
              className={styles.motivationalOrbImg}
            />
          </span>
          <div className={styles.motivationalText}>
            <span className={styles.motivationalTitle}>Be kind to yourself.</span>
            <span className={styles.motivationalSub}>One choice at a time.</span>
          </div>
        </div>
      </div>

      {/* ── ADMIN-CONTROLLED PROFILE INVITATION POPUP ── */}
      {showSecondVisitPopup && popupSettings.enabled && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={popupSettings.modalTitle || "Welcome back! Create a free profile"}
          style={{
            position: "fixed", inset: 0, zIndex: 9000,
            background: "rgba(80,60,110,0.45)",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: 20,
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowSecondVisitPopup(false); }}
        >
          <div style={{
            background: "#FAF7FD",
            borderRadius: 22,
            padding: "32px 28px",
            maxWidth: 380,
            width: "100%",
            textAlign: "center",
            boxShadow: "0 8px 40px rgba(116,100,172,0.25)",
            position: "relative",
          }}>
            <button
              onClick={() => setShowSecondVisitPopup(false)}
              style={{ position: "absolute", top: 14, right: 18, background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#A899C0" }}
              aria-label="Close popup"
            >×</button>
            <div style={{ fontSize: 38, marginBottom: 10 }}>🌸</div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: "#3D2D5E", marginBottom: 8 }}>
              {popupSettings.modalTitle || "Save your MoodFlips?"}
            </h2>
            <p style={{ fontSize: 14, color: "#5A4A7A", lineHeight: 1.6, marginBottom: 20 }}>
              {popupSettings.modalDescription || "Create a free profile to save your moods, actions, and progress toward your 7-Day MoodFlip Report."}
            </p>
            <a
              href={popupSettings.buttonLink || "/register"}
              style={{
                display: "inline-block",
                background: "linear-gradient(135deg, #7464AC 0%, #9C6FBF 100%)",
                color: "#fff", borderRadius: 14, padding: "11px 28px",
                fontWeight: 700, fontSize: 14, textDecoration: "none",
                boxShadow: "0 3px 14px rgba(116,100,172,0.22)",
                marginBottom: 10,
              }}
            >
              {popupSettings.buttonText || "Create Free Profile"}
            </a>
            {popupSettings.showMaybeLater !== false && (
              <>
                <br />
                <button
                  onClick={() => setShowSecondVisitPopup(false)}
                  style={{ background: "none", border: "none", fontSize: 12, color: "#A899C0", cursor: "pointer", marginTop: 6 }}
                >
                  Maybe later
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── MOOD LIFT SAVE CONFIRMATION MODAL ── */}
      {saveModalMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mood-lift-save-modal-title"
          style={{
            position: "fixed", inset: 0, zIndex: 9500,
            background: "rgba(30, 20, 50, 0.55)",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: 20,
            backdropFilter: "blur(4px)",
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSaveModalMessage("");
          }}
        >
          <div style={{
            background: "#FEFAF8",
            borderRadius: 24,
            padding: "34px 28px 28px",
            maxWidth: 440,
            width: "100%",
            textAlign: "center",
            boxShadow: "0 16px 48px rgba(79, 67, 139, 0.25)",
            border: "1px solid #E4DAD7",
            position: "relative",
          }}>
            <button
              ref={saveModalCloseRef}
              type="button"
              onClick={() => setSaveModalMessage("")}
              style={{ position: "absolute", top: 14, right: 17, background: "none", border: "none", fontSize: 22, cursor: "pointer", color: "#A49BA8", padding: 4 }}
              aria-label="Close save confirmation"
            >×</button>
            <div
              aria-hidden="true"
              style={{
                width: 52, height: 52, borderRadius: "50%", margin: "0 auto 14px",
                display: "flex", alignItems: "center", justifyContent: "center",
                background: "#E7F5EC", color: "#33845B", fontSize: 27, fontWeight: 800,
              }}
            >✓</div>
            <h2 id="mood-lift-save-modal-title" style={{ fontSize: 22, fontWeight: 800, color: "#4F438B", marginBottom: 12, fontFamily: "serif" }}>
              Mood Lift saved
            </h2>
            <p style={{ fontSize: 14, color: "#5C527A", lineHeight: 1.65, marginBottom: 24, whiteSpace: "pre-line" }}>
              {saveModalMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                if (saveModalLinksToReport) {
                  window.location.assign("/profile?tab=My%207-Day%20Report");
                  return;
                }
                setSaveModalMessage("");
              }}
              style={{
                width: "100%",
                background: "linear-gradient(135deg, #7464AC 0%, #4F438B 100%)",
                color: "#fff", borderRadius: 14, padding: "12px 24px",
                border: "none", fontWeight: 700, fontSize: 14, cursor: "pointer",
                boxShadow: "0 4px 14px rgba(116,100,172,0.3)",
              }}
            >
              {saveModalLinksToReport ? "Get my report" : "Got it"}
            </button>
          </div>
        </div>
      )}

      {/* ── AUTH REQUIRED TO SAVE MODAL ── */}
      {showAuthRequiredModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in required to save Mood Lifts"
          style={{
            position: "fixed", inset: 0, zIndex: 9999,
            background: "rgba(30, 20, 50, 0.55)",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: 20,
            backdropFilter: "blur(4px)",
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowAuthRequiredModal(false); }}
        >
          <div style={{
            background: "#FEFAF8",
            borderRadius: 24,
            padding: "32px 28px",
            maxWidth: 400,
            width: "100%",
            textAlign: "center",
            boxShadow: "0 16px 48px rgba(79, 67, 139, 0.25)",
            border: "1px solid #E4DAD7",
            position: "relative",
          }}>
            <button
              onClick={() => setShowAuthRequiredModal(false)}
              style={{ position: "absolute", top: 16, right: 18, background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#A49BA8" }}
              aria-label="Close"
            >×</button>
            <div style={{ fontSize: 36, marginBottom: 12 }}>🔐</div>
            <h2 style={{ fontSize: 21, fontWeight: 800, color: "#1A143F", marginBottom: 8, fontFamily: "serif" }}>
              Sign In Required
            </h2>
            <p style={{ fontSize: 14, color: "#5C527A", lineHeight: 1.6, marginBottom: 24 }}>
              You can explore and flip moods freely! To save your Mood Lifts to your profile and build your 7-Day MoodFlip Report, please sign in or create a free profile.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <a
                href="/login?redirect=/profile"
                style={{
                  display: "block",
                  background: "linear-gradient(135deg, #7464AC 0%, #4F438B 100%)",
                  color: "#fff", borderRadius: 14, padding: "12px 24px",
                  fontWeight: 700, fontSize: 14, textDecoration: "none",
                  boxShadow: "0 4px 14px rgba(116,100,172,0.3)",
                }}
              >
                Sign In to My Profile
              </a>
              <a
                href="/register"
                style={{
                  display: "block",
                  background: "#F4EBF5",
                  color: "#4F438B", borderRadius: 14, padding: "11px 24px",
                  fontWeight: 700, fontSize: 14, textDecoration: "none",
                  border: "1px solid #E4DAD7",
                }}
              >
                Create Free Profile
              </a>
              <button
                type="button"
                onClick={() => setShowAuthRequiredModal(false)}
                style={{ background: "none", border: "none", fontSize: 13, color: "#A49BA8", cursor: "pointer", marginTop: 4 }}
              >
                Continue without saving
              </button>
            </div>
          </div>
        </div>
      )}

    </section>
  );
}
