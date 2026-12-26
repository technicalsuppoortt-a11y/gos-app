import { useRef, type ReactNode, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Globe, Moon, RotateCcw, ShieldCheck, Sun, Type } from "lucide-react";
import { defaultBrandFont } from "@/modules/brand-engine/data/brandFonts";
import { StudioSelect } from "./StudioSelect";
import { AIGenerateMark } from "./AIGenerateMark";
import { actions } from "@/modules/brand-engine/store/brandSlice";
import { useAppDispatch, useAppSelector } from "@/modules/brand-engine/store/hooks";
import { useDeferredBrandMode } from "@/modules/brand-engine/hooks/useDeferredBrandMode";
import {
  brandFonts,
  arabicBrandFonts,
  resolveBrandTheme,
  type BrandElement,
  type BrandElementCandidate,
  type BrandElementGeneration,
} from "@/modules/brand-engine/data/brandTheme";
import { resolveBrandMode } from "@/modules/brand-engine/data/studioColorPresets";
import {
  MAX_THEME_BRIGHTNESS,
  MIN_THEME_BRIGHTNESS,
  clampThemeBrightness,
  extractVioletBrightnessFromPaletteId,
  getVioletShadeStops,
  readableVioletForeground,
  resolveVioletPaletteWithBrightness,
  syncSharedWorkspaceBrightness,
} from "@/modules/brand-engine/data/violetTheme";

const FONT_STYLE_TAG: Record<string, [string, string]> = {
  "Plus Jakarta Sans": ["Geometric SaaS · Crisp", "هندسي عصري · واضح"],
  "Space Grotesk": ["Tech Display · Bold", "تقني حديث · بارز"],
  "Outfit": ["Clean Modern · Balanced", "عصري متوازن · ناعم"],
  "Sora": ["Futuristic · Precision", "مستقبلي · دقيق"],
  "DM Sans": ["Humanist · Approachable", "إنساني مريح · ودود"],
  "Inter": ["Neutral UI · High Legibility", "واجهة قياسية · مقروئية عالية"],
  "Manrope": ["Executive Sans · Sharp", "احترافي للأعمال · حاد"],
  "Playfair Display": ["Editorial Serif · Luxury", "تحريري فخم · كلاسيكي"],
  "Cairo": ["Modern Arabic · Geometric", "عربي عصري · هندسي"],
  "Tajawal": ["Clean Arabic UI · Friendly", "واجهة عربية ناعمة · واضح"],
  "Almarai": ["Crisp Editorial · Readable", "وضوح عالي · متزن"],
  "Readex Pro": ["Contemporary · Tech Arabic", "معاصر · تقني"],
  "Amiri": ["Classic Calligraphic · Heritage", "خط أميري الأصيل · تراثي"],
};

export function StudioGuidedChoices({
  busy,
  connected,
  onGenerate,
  onApply,
  logoPanel,
  generatorPanel,
  activeSection,
  onSectionChange: setActiveSection,
}: {
  logoPanel: ReactNode;
  generatorPanel: ReactNode;
  activeSection: "name" | "colors" | "typography" | "logo";
  onSectionChange: (section: "name" | "colors" | "typography" | "logo") => void;
  busy: boolean;
  connected: boolean;
  onGenerate: (element: BrandElement) => void;
  onApply: (element: BrandElement, candidate: BrandElementCandidate) => boolean;
}) {
  const state = useAppSelector((s) => s.brand),
    dispatch = useAppDispatch();
  const ar = state.language === "ar",
    t = (en: string, arabic: string) => (ar ? arabic : en);
  const fontPreview = t("Your brand, clearly.", "هوية واضحة لبراندك");
  const activeBrandMode = resolveBrandMode(state);
  const [displayBrandMode, selectBrandMode] = useDeferredBrandMode(activeBrandMode);
  const theme = resolveBrandTheme(state),
    colors = theme[activeBrandMode];
  const activeBrightness = extractVioletBrightnessFromPaletteId(
    theme.paletteId,
    state.pageParameters["branding"]?.["themeBrightness"] ?? theme.themeBrightness,
  );
  const shadeStops = getVioletShadeStops();
  const deepStop = shadeStops[0]!;
  const midStop = shadeStops[3]!;
  const brightStop = shadeStops[shadeStops.length - 1]!;
  const activeShadedPalette = resolveVioletPaletteWithBrightness(activeBrightness);
  const shadeBadgeFg = readableVioletForeground(activeShadedPalette.primary);
  const updateBrightness = (rawNext: number) => {
    const clamped = clampThemeBrightness(rawNext);
    dispatch(actions.setThemeBrightness(clamped));
    syncSharedWorkspaceBrightness(clamped);
  };
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const sections = [
    { id: "name" as const, label: t("Name", "الاسم") },
    { id: "colors" as const, label: t("Colors", "الألوان") },
    { id: "typography" as const, label: t("Typography", "الخطوط") },
    { id: "logo" as const, label: t("Logo", "اللوجو") },
  ];
  const sectionIndex = sections.findIndex((section) => section.id === activeSection);
  const navigateTabs = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = sections.length - 1;
    else if (event.key === "ArrowRight") next = (index + (ar ? -1 : 1) + sections.length) % sections.length;
    else if (event.key === "ArrowLeft") next = (index + (ar ? 1 : -1) + sections.length) % sections.length;
    else return;
    event.preventDefault();
    setActiveSection(sections[next]!.id);
    tabs.current[next]?.focus();
  };
  const generations = (state.pageParameters["branding"]?.["elementGenerations"] || {}) as Partial<
    Record<BrandElement, BrandElementGeneration>
  >;
  const allNames = (generations.name?.suggestions ?? []).filter((candidate) => candidate.name);
  const names = allNames.slice(-3);
  const trimmedBrandName = state.brandName.trim();
  const isNameReady = trimmedBrandName.length >= 2;
  const brandSlug =
    trimmedBrandName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "your-brand";
  const brandInitial = (trimmedBrandName || (ar ? "ب" : "B")).slice(0, 1).toUpperCase();
  const activeFontName = ar ? theme.typography.arabic : theme.typography.heading;

  const typographyFonts = [
    defaultBrandFont,
    ...(state.brandLanguage === "Arabic" ? arabicBrandFonts : brandFonts).filter((font) => font !== defaultBrandFont),
  ];
  const selectedTypographyFont = state.brandLanguage === "Arabic" ? theme.typography.arabic : theme.typography.heading;
  const topTypographyFonts = typographyFonts.slice(0, 3);
  const visibleTypographyFonts = topTypographyFonts.some((font) => font === selectedTypographyFont)
    ? topTypographyFonts
    : [defaultBrandFont, selectedTypographyFont, ...topTypographyFonts.slice(1, 2)];
  const fontTagFor = (font: string) => {
    if (font === defaultBrandFont) return t("System Balanced · Bilingual", "الخط القياسي المتوازن · ثنائي اللغة");
    const pair = FONT_STYLE_TAG[font];
    return pair ? (ar ? pair[1] : pair[0]) : t("Curated Brand Typeface", "خط احترافي للهوية");
  };
  const generate = (element: BrandElement, label: string) => (
    <button
      type="button"
      id={`studio-generate-${element}`}
      className="studio-element-generate"
      disabled={busy}
      aria-label={label}
      title={
        !connected
          ? t("Connect AI in AI Center to generate", "فعّل اتصال AI من إعدادات المنصة للتوليد")
          : label
      }
      onClick={() => onGenerate(element)}
    >
      <AIGenerateMark size={14} />
      <span>{label}</span>
    </button>
  );

  return (
    <div className="studio-compact-editor">
      <div className="studio-editor-tabs" role="tablist" aria-label={t("Brand identity sections", "أقسام هوية البراند")}>
        {sections.map((section, index) => (
          <button
            key={section.id}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            id={`studio-tab-${section.id}`}
            type="button"
            role="tab"
            aria-selected={activeSection === section.id}
            aria-controls={`studio-panel-${section.id}`}
            tabIndex={activeSection === section.id ? 0 : -1}
            onClick={() => setActiveSection(section.id)}
            onKeyDown={(event) => navigateTabs(event, index)}
          >
            <span className="studio-tab-index" aria-hidden="true">
              {index + 1}
            </span>
            {section.label}
          </button>
        ))}
      </div>

      {/* Section 1: Name */}
      <section
        className="studio-guided-section studio-name-column"
        id="studio-panel-name"
        role="tabpanel"
        aria-labelledby="studio-tab-name"
        hidden={activeSection !== "name"}
      >
        <div className="studio-section-heading">
          <span className="studio-section-number">1</span>
          <div>
            <h2 id="studio-summary-heading" tabIndex={-1}>
              {t("Your brand name", "اسم البراند")}
            </h2>
            <p>
              {t(
                "Enter your brand name or generate 3 tailored AI suggestions.",
                "اكتب اسم براندك أو ولّد ٣ اقتراحات مخصصة لمجالك بالذكاء الاصطناعي.",
              )}
            </p>
          </div>
          {generate("name", t("Generate Brand Name", "ولّد اسم البراند"))}
          {names.length > 0 && <span className="studio-choice-count">{names.length}</span>}
        </div>

        <article className="studio-element-card studio-name-input studio-name-form-card">
          <div className="studio-name-form-header">
            <label htmlFor="studio-brand-name">{t("Brand name", "اسم البراند")}</label>
            <div className="studio-name-form-badges">
              <span className="studio-name-status-pill" data-ready={isNameReady ? "true" : "false"}>
                {isNameReady && <Check size={11} aria-hidden="true" />}
                {isNameReady ? t("Ready", "جاهز") : t("2+ chars", "حرفان على الأقل")}
              </span>
              <span className="studio-name-char-count" dir="ltr">
                {trimmedBrandName.length}/80
              </span>
            </div>
          </div>
          <div className="studio-name-input-field">
            <span className="studio-name-input-monogram" aria-hidden="true">
              {brandInitial}
            </span>
            <input
              id="studio-brand-name"
              value={state.brandName}
              disabled={busy}
              maxLength={80}
              onChange={(e) => dispatch(actions.setBrandName(e.target.value))}
              placeholder={t("e.g. Veloce Studio, Lumina Health", "مثال: لومينا، مدار الأعمال")}
              aria-describedby="studio-brand-name-hint"
            />
          </div>
          <div className="studio-name-form-footer">
            <ShieldCheck size={13} aria-hidden="true" />
            <p id="studio-brand-name-hint" className="studio-field-hint">
              {t(
                "Synced automatically across your website header, dashboard, and client portal.",
                "يتم تطبيقه تلقائيًا في موقعك ولوحة التحكم وبوابة العملاء.",
              )}
            </p>
          </div>
        </article>

        <div className="lb-wordmark-preview" aria-hidden="true">
          <div className="lb-wordmark-chrome">
            <span className="lb-wordmark-live-badge">
              <b />
              {t("Live Wordmark Preview", "معاينة حية للاسم")}
            </span>
            <span className="lb-wordmark-domain" dir="ltr">
              <Globe size={11} />
              {brandSlug}.upklick.net
            </span>
          </div>
          <div
            className="lb-wordmark-stage"
            style={
              activeBrandMode === "dark"
                ? { backgroundColor: colors.background, backgroundImage: "none", borderBottom: `1px solid ${colors.border}` }
                : undefined
            }
          >
            <span
              className="lb-wordmark-mark"
              style={{
                backgroundColor: `${colors.primary}22`,
                borderColor: `${colors.primary}48`,
                color: colors.primary,
              }}
            >
              {brandInitial}
            </span>
            <div className="lb-wordmark-copy">
              <span
                className="lb-wordmark-text"
                style={{ fontFamily: activeFontName, color: colors.primary }}
                dir="auto"
              >
                {trimmedBrandName || t("Your Brand", "براندك")}
              </span>
              <i style={{ background: colors.primary }} />
            </div>
          </div>
          <div className="lb-wordmark-meta">
            <span>
              {t("Font:", "الخط:")} <strong dir="ltr">{activeFontName}</strong>
            </span>
            <span>{activeBrandMode === "dark" ? t("Dark Surface", "الوضع الداكن") : t("Light Surface", "الوضع الفاتح")}</span>
          </div>
        </div>

        {names.length === 0 && (
          <ul className="lb-name-tips" aria-label={t("Naming guidelines", "إرشادات اختيار الاسم")}>
            <li>
              <span className="lb-name-tip-icon" aria-hidden="true">
                <Check size={12} />
              </span>
              <div>
                <strong>{t("Short & spoken clearly", "قصير وسهل النطق")}</strong>
                <small>{t("Aim for 1–2 crisp words customers recall instantly.", "كلمة أو كلمتان يسهل تذكرهما من أول مرة.")}</small>
              </div>
            </li>
            <li>
              <span className="lb-name-tip-icon" aria-hidden="true">
                <Check size={12} />
              </span>
              <div>
                <strong>{t("Effortless to spell", "سهل الكتابة والبحث")}</strong>
                <small>{t("Clean spelling works better in URLs and search.", "إملاء واضح يسهّل كتابة الرابط والبحث عنك.")}</small>
              </div>
            </li>
            <li>
              <span className="lb-name-tip-icon" aria-hidden="true">
                <Check size={12} />
              </span>
              <div>
                <strong>{t("Outcome over literal task", "يعكس القيمة لا الخدمة الحرفية")}</strong>
                <small>{t("Hint at the transformation your clients get.", "ركّز على الأثر والنتيجة التي يحصل عليها عميلك.")}</small>
              </div>
            </li>
          </ul>
        )}
        {names.length > 0 && (
          <div
            className="studio-name-options studio-top-name-options"
            role="group"
            aria-label={t("Top 3 AI brand name suggestions", "أبرز ٣ اقتراحات لاسم البراند")}
          >
            {names.map((candidate, index) => (
              <button
                type="button"
                key={candidate.id}
                aria-pressed={candidate.name === state.brandName}
                disabled={busy}
                onClick={() => onApply("name", candidate)}
              >
                <span className="studio-choice-radio" aria-hidden="true" />
                <span className="studio-name-option-copy">
                  <strong>{candidate.name}</strong>
                  {candidate.rationale && <small>{candidate.rationale}</small>}
                </span>
                <span className="studio-name-rank-badge" aria-hidden="true">
                  0{index + 1}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Colors */}
      <section
        className="studio-guided-section studio-visual-choices"
        id="studio-panel-colors"
        role="tabpanel"
        aria-labelledby="studio-tab-colors"
        hidden={activeSection !== "colors"}
      >
        <div className="studio-section-heading">
          <span className="studio-section-number">2</span>
          <div>
            <h2 id="studio-visual-heading">{t("Colors", "الألوان")}</h2>
            <p>
              {t(
                "One unified Violet Indigo theme engineered for crisp Light & Dark contrast.",
                "سمة Violet Indigo موحّدة مضبوطة التباين للوضعين الفاتح والداكن.",
              )}
            </p>
          </div>
        </div>
        <article className="studio-element-card studio-colors-card">
          <div
            className="lb-theme-card"
            style={{
              "--theme-primary": activeShadedPalette.primary,
              "--theme-accent": activeShadedPalette.accent,
              "--theme-soft": activeShadedPalette.soft,
              "--theme-dark": activeShadedPalette.darkBg,
            } as React.CSSProperties}
          >
            <div className="lb-theme-card-top">
              <span className="lb-theme-mini-swatches" aria-hidden="true">
                <i style={{ backgroundColor: activeShadedPalette.primary }} title="Primary" />
                <i style={{ backgroundColor: activeShadedPalette.accent }} title="Accent" />
                <i style={{ backgroundColor: activeShadedPalette.darkBg }} title="Dark Surface" />
              </span>
              <div className="lb-theme-card-copy">
                <div className="lb-theme-card-title-row">
                  <strong>Violet Indigo</strong>
                  <span className="lb-theme-active-badge">
                    <Check size={11} aria-hidden="true" />
                    {t("Active", "مفعّل")}
                  </span>
                </div>
                <small>
                  <ShieldCheck size={12} aria-hidden="true" />
                  {t(
                    "WCAG AA · Unified across dashboard & previews",
                    "تباين قياسي · موحّد في الداشبورد والمعاينات",
                  )}
                </small>
              </div>
              <div
                className="lb-theme-mode-switch"
                role="group"
                aria-label={t("Default surface mode", "وضع السطح الافتراضي")}
              >
                {(["light", "dark"] as const).map((surfaceMode) => {
                  const activeMode = displayBrandMode === surfaceMode;
                  return (
                    <button
                      key={surfaceMode}
                      type="button"
                      aria-pressed={activeMode}
                      disabled={busy}
                      onClick={() => selectBrandMode(surfaceMode)}
                      className={`lb-theme-mode-btn${activeMode ? " is-active" : ""}`}
                      style={
                        activeMode
                          ? { backgroundColor: activeShadedPalette.primary, color: shadeBadgeFg }
                          : undefined
                      }
                    >
                      {surfaceMode === "light" ? <Sun size={12} aria-hidden="true" /> : <Moon size={12} aria-hidden="true" />}
                      <span>{surfaceMode === "light" ? t("Light", "فاتح") : t("Dark", "داكن")}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className="lb-theme-shade-panel"
            role="group"
            aria-label={t("Brightness & Shade — Violet Indigo", "درجة اللون والسطوع — Violet Indigo")}
          >
            <div className="lb-theme-shade-header">
              <div className="lb-theme-shade-title">
                <span
                  className="lb-theme-shade-dot"
                  style={{ background: activeShadedPalette.primary }}
                  aria-hidden="true"
                />
                <div>
                  <h3>{t("Brightness & Shade — Violet Indigo", "درجة اللون والسطوع — Violet Indigo")}</h3>
                  <p>
                    {t(
                      "Adjust brightness and shades within Violet Indigo across Light & Dark modes.",
                      "اضبط السطوع ودرجة اللون ضمن عائلة Violet Indigo في الوضعين الفاتح والداكن.",
                    )}
                  </p>
                </div>
              </div>

              <div className="lb-theme-shade-meta">
                <span
                  className="lb-theme-shade-hex-pill"
                  style={{ background: activeShadedPalette.primary, color: shadeBadgeFg }}
                  dir="ltr"
                >
                  {activeShadedPalette.primary.toUpperCase()} ·{" "}
                  {activeBrightness === 0
                    ? t("Base", "الأساسي")
                    : activeBrightness > 0
                      ? `+${activeBrightness}%`
                      : `${activeBrightness}%`}
                </span>
                {activeBrightness !== 0 && (
                  <button
                    type="button"
                    className="lb-theme-shade-reset-btn"
                    disabled={busy}
                    onClick={() => updateBrightness(0)}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>{t("Reset shade", "الدرجة الأصلية")}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="lb-theme-shade-controls">
              <div
                className="lb-theme-shade-swatches"
                role="radiogroup"
                aria-label={t("Shade presets", "درجات اللون الجاهزة")}
              >
                {shadeStops.map((stop) => {
                  const selectedStop = Math.abs(activeBrightness - stop.offset) <= 4;
                  const stopFg = readableVioletForeground(stop.primary);
                  const stopTitle =
                    stop.offset === 0
                      ? t("Base shade (0%)", "الدرجة الأساسية (0%)")
                      : stop.offset < 0
                        ? `${t("Deeper", "أغمق")} (${stop.offset}%)`
                        : `${t("Brighter", "أفتح")} (+${stop.offset}%)`;
                  return (
                    <button
                      key={stop.offset}
                      type="button"
                      role="radio"
                      aria-checked={selectedStop}
                      aria-label={stopTitle}
                      title={stopTitle}
                      disabled={busy}
                      className={`lb-theme-shade-swatch${selectedStop ? " is-active" : ""}${stop.offset === 0 ? " is-base" : ""}`}
                      style={{ background: stop.primary, color: stopFg }}
                      onClick={() => updateBrightness(stop.offset)}
                    >
                      {selectedStop ? <Check size={12} aria-hidden="true" /> : stop.offset === 0 ? <i /> : null}
                    </button>
                  );
                })}
              </div>

              <div className="lb-theme-shade-slider-wrap">
                <span className="lb-theme-shade-end-label">
                  <Moon size={12} aria-hidden="true" />
                  {t("Deeper", "أغمق")}
                </span>
                <input
                  type="range"
                  dir="ltr"
                  className="lb-theme-shade-slider"
                  min={MIN_THEME_BRIGHTNESS}
                  max={MAX_THEME_BRIGHTNESS}
                  step={1}
                  disabled={busy}
                  value={activeBrightness}
                  aria-label={t("Theme brightness and shade", "مستوى سطوع ودرجة السمة")}
                  style={{
                    "--shade-track-start": deepStop.primary,
                    "--shade-track-mid": midStop.primary,
                    "--shade-track-end": brightStop.primary,
                    "--shade-thumb": activeShadedPalette.primary,
                  } as React.CSSProperties}
                  onChange={(e) => updateBrightness(Number(e.target.value))}
                />
                <span className="lb-theme-shade-end-label">
                  <Sun size={12} aria-hidden="true" />
                  {t("Brighter", "أفتح")}
                </span>
              </div>

              <div className="lb-theme-shade-dual-preview" aria-hidden="true">
                <span
                  className="lb-theme-shade-mode-chip is-light"
                  style={{
                    background: activeShadedPalette.soft,
                    color: activeShadedPalette.hover,
                    borderColor: activeShadedPalette.accent,
                  }}
                >
                  <Sun size={11} />
                  {t("Light", "فاتح")}
                  <i style={{ background: activeShadedPalette.primary }} />
                </span>
                <span
                  className="lb-theme-shade-mode-chip is-dark"
                  style={{
                    background: activeShadedPalette.darkBg,
                    color: activeShadedPalette.accent,
                  }}
                >
                  <Moon size={11} />
                  {t("Dark", "داكن")}
                  <i style={{ background: activeShadedPalette.primary }} />
                </span>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Section 3: Typography — Elevated Specimen & Font Pairing Studio */}
      <section
        className="studio-guided-section studio-typography-section"
        id="studio-panel-typography"
        role="tabpanel"
        aria-labelledby="studio-tab-typography"
        hidden={activeSection !== "typography"}
      >
        <div className="studio-section-heading">
          <span className="studio-section-number">3</span>
          <div>
            <h2 id="studio-typography-heading">{t("Typography", "الخطوط")}</h2>
            <p>
              {t(
                "Pair expressive headings with ultra-legible dashboard & body text.",
                "اختر طابع الخط المتناسق للعناوين وواجهة المنصة.",
              )}
            </p>
          </div>
          {generate("typography", t("Generate Typography", "ولّد الخطوط"))}
        </div>

        {/* Live Architectural Typography Specimen Card */}
        <div className="studio-type-specimen-card" aria-hidden="true">
          <div className="studio-type-specimen-chrome">
            <span className="studio-type-specimen-badge">
              <Type size={12} />
              {t("Live Type Specimen", "معاينة حية للخط")}
            </span>
            <span className="studio-type-specimen-font-pill" dir="ltr">
              {selectedTypographyFont}
            </span>
          </div>
          <div
            className="studio-type-specimen-body"
            style={
              activeBrandMode === "dark"
                ? { backgroundColor: colors.background, color: colors.text }
                : undefined
            }
          >
            <span className="studio-type-specimen-glyph" style={{ fontFamily: selectedTypographyFont }}>
              {ar || state.brandLanguage === "Arabic" ? "أب" : "Aa"}
            </span>
            <div className="studio-type-specimen-sample" style={{ fontFamily: selectedTypographyFont }}>
              <strong dir="auto" style={activeBrandMode === "dark" ? { color: colors.text } : undefined}>
                {trimmedBrandName || t("Modern SaaS Identity", "هوية رقمية احترافية")}
              </strong>
              <span dir={ar ? "rtl" : "ltr"} style={activeBrandMode === "dark" ? { color: colors.mutedText } : undefined}>
                {t(
                  "Engineered for crisp readability across hero headlines, metrics, and UI controls.",
                  "مصمم بوضوح فائق للعناوين الرئيسية والأرقام وعناصر واجهة المستخدم.",
                )}
              </span>
            </div>
          </div>
          <div className="studio-type-specimen-scale">
            <span dir="ltr">Display 28px · Heading 18px · Body 14px</span>
            <strong>
              {state.brandLanguage === "Bilingual"
                ? t("AR + EN Synced", "عربي + إنجليزي")
                : state.brandLanguage === "Arabic"
                  ? t("Arabic RTL", "عربي")
                  : t("Global Latin", "إنجليزي")}
            </strong>
          </div>
        </div>

        <article className="studio-element-card studio-typography-card">
          <label htmlFor="studio-font">{t("Curated font systems", "أنظمة الخطوط المختارة")}</label>
          <div
            className="studio-font-options"
            role="group"
            aria-label={t("Top typography choices", "أبرز اختيارات الخطوط")}
          >
            {visibleTypographyFonts.map((font) => {
              const isPressed =
                font === defaultBrandFont
                  ? Object.values(theme.typography).every((value) => value === defaultBrandFont)
                  : selectedTypographyFont === font;
              return (
                <button
                  type="button"
                  key={font}
                  className="studio-font-card-btn"
                  style={font === defaultBrandFont ? { gridColumn: "1 / -1" } : undefined}
                  aria-pressed={isPressed}
                  disabled={busy}
                  onClick={() => dispatch(actions.setFontPersonality(font))}
                >
                  <span className="studio-font-glyph-tile" style={{ fontFamily: font }} aria-hidden="true">
                    {ar || state.brandLanguage === "Arabic" ? "أب" : "Aa"}
                  </span>
                  <span className="studio-font-card-copy">
                    <span className="studio-font-card-title-row">
                      <strong dir={font === defaultBrandFont && ar ? "rtl" : "ltr"}>
                        {font === defaultBrandFont ? t("Default brand font", "خط البراند الافتراضي") : font}
                      </strong>
                      <em className="studio-font-tag">{fontTagFor(font)}</em>
                    </span>
                    <small lang={state.language} dir={ar ? "rtl" : "ltr"} style={{ fontFamily: font }}>
                      {fontPreview}
                    </small>
                  </span>
                  {isPressed ? (
                    <span className="studio-font-selected-check" aria-hidden="true">
                      <Check size={13} />
                    </span>
                  ) : (
                    <span className="studio-choice-radio" aria-hidden="true" />
                  )}
                </button>
              );
            })}
            <StudioSelect
              id="studio-font"
              label={t("More Typefaces", "خطوط إضافية")}
              triggerLabel={t("Browse More Typefaces", "استعراض المزيد من الخطوط")}
              triggerClassName="studio-more-choice-tile studio-more-fonts-trigger"
              value={selectedTypographyFont}
              disabled={busy}
              ar={ar}
              onChange={(value) =>
                value === "business-context"
                  ? onGenerate("typography")
                  : dispatch(actions.setFontPersonality(value === "triptograph-default" ? defaultBrandFont : value))
              }
              options={[
                {
                  value: "triptograph-default",
                  label: t("Default brand font", "خط البراند الافتراضي"),
                  font: defaultBrandFont,
                  preview: fontPreview,
                },
                ...typographyFonts.map((font) => ({ value: font, label: font, font, preview: fontPreview })),
                { value: "business-context", label: t("Use my business context", "استخدم بيانات حسابي") },
              ]}
            />
          </div>
          {state.brandLanguage === "Bilingual" && (
            <div className="studio-bilingual-font-pill">
              <span>{t("Paired Arabic Font:", "الخط العربي المرافق:")}</span>
              <strong style={{ fontFamily: theme.typography.arabic }}>
                {theme.typography.arabic} — {fontPreview}
              </strong>
            </div>
          )}
        </article>
        {!connected && (
          <p className="studio-guided-note">
            {t(
              "Manual choices are available. AI generation needs a connected AI Center.",
              "تقدر تختار وتكتب بنفسك. التوليد يحتاج اتصال AI مفعّل في المنصة.",
            )}
          </p>
        )}
        {Object.keys(generations).length > 0 && (
          <span className="sr-only">
            {t("Your previous generation answers are saved.", "إجابات التوليد السابقة محفوظة.")}
          </span>
        )}
      </section>

      {/* Section 4: Logo */}
      <div id="studio-panel-logo" role="tabpanel" aria-labelledby="studio-tab-logo" hidden={activeSection !== "logo"}>
        {logoPanel}
      </div>
      {generatorPanel}

      <div className="studio-editor-footer">
        <span>
          {t(`Section ${sectionIndex + 1} of ${sections.length}`, `القسم ${sectionIndex + 1} من ${sections.length}`)}
        </span>
        <div>
          {sectionIndex > 0 && (
            <button
              type="button"
              className="studio-text-button studio-prev-btn"
              onClick={() => setActiveSection(sections[sectionIndex - 1]!.id)}
            >
              {ar ? <ArrowRight size={14} aria-hidden="true" /> : <ArrowLeft size={14} aria-hidden="true" />}
              {t("Previous", "السابق")}
            </button>
          )}
          {sectionIndex < sections.length - 1 && (
            <button
              type="button"
              className="studio-section-next"
              onClick={() => setActiveSection(sections[sectionIndex + 1]!.id)}
            >
              {t(`Next: ${sections[sectionIndex + 1]!.label}`, `التالي: ${sections[sectionIndex + 1]!.label}`)}
              {ar ? <ArrowLeft size={14} aria-hidden="true" /> : <ArrowRight size={14} aria-hidden="true" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
