import { useLocale } from '../i18n/locale';
import React, { useState, useEffect, useRef } from 'react';

import {
    IconClose,
    IconCompass,
    IconGhost,
    IconHelp,
    IconModule,
    IconNetwork,
    IconPause,
    IconPlay,
    IconEntry,
    IconReset,
    IconShuffle,
    IconSparkles,
} from './icons';

const SimulationControls = ({
    isPlaying,
    onToggle,
    onReset,
    stepCount = 0,
    speed = 2500,
    onSpeedChange,
    currentLabel = '',
    strategy = 'smart',
    onStrategyChange,
    mode = 'auto',
    onModeChange,
    visitedCount = 0,
    totalNodes = 0,
    showTutorial = true,
    onToggleTutorial,
}) => {
    const {t} = useLocale();
const speedOptions = [
    { label: t('Slow','Yavaş'), value: 3500 },
    { label: t('Normal','Normal'), value: 2500 },
    { label: t('Fast','Hızlı'), value: 1200 },
];

const strategyOptions = [
    { label: t('Smart','Akıllı'), value: 'smart', Icon: IconSparkles, hint: t('Entry points → DFS, hub pause','Girişten başlar, bağlantı noktalarında durur') },
    { label: t('Entry Flow','Girişten'), value: 'entryFirst', Icon: IconEntry, hint: t('Follow execution flow','Çağrıları izle') },
    { label: t('Hub Tour','Merkezler'), value: 'hubsFirst', Icon: IconNetwork, hint: t('Most connected first','En bağlı olanlar önce') },
    { label: t('By File','Dosyalar'), value: 'byFile', Icon: IconModule, hint: t('File by file traversal','Dosya dosya gez') },
    { label: t('Random','Rastgele'), value: 'random', Icon: IconShuffle, hint: t('Original random walk','Rastgele gez') },
];

const modeOptions = [
    { label: t('Auto','Otomatik'), value: 'auto', Icon: IconPlay },
    { label: t('Explore','Keşfet'), value: 'explore', Icon: IconCompass },
];

    const [showGuide, setShowGuide] = useState(false);
    const [showStrategyPicker, setShowStrategyPicker] = useState(false);

    const helpButtonRef = useRef(null);
    const guideRef = useRef(null);
    const strategyWrapperRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (showGuide) {
                const clickOnHelpButton = helpButtonRef.current && helpButtonRef.current.contains(event.target);
                const clickInsideGuide = guideRef.current && guideRef.current.contains(event.target);
                if (!clickOnHelpButton && !clickInsideGuide) {
                    setShowGuide(false);
                }
            }

            if (showStrategyPicker) {
                if (strategyWrapperRef.current && !strategyWrapperRef.current.contains(event.target)) {
                    setShowStrategyPicker(false);
                }
            }
        };

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
                if (showGuide) {
                    setShowGuide(false);
                }
                if (showStrategyPicker) {
                    setShowStrategyPicker(false);
                }
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [showGuide, showStrategyPicker]);

    const coveragePercent = totalNodes > 0 ? Math.round((visitedCount / totalNodes) * 100) : 0;
    const currentStrategy = strategyOptions.find(s => s.value === strategy) || strategyOptions[0];

    return (
        <div className="sim-controls">
            {/* Help */}
            <button
                ref={helpButtonRef}
                onClick={() => setShowGuide(prev => !prev)}
                className={`sim-btn sim-btn-help ${showGuide ? 'active' : ''}`}
                title={t('What is this?','Bu nedir?')}
                aria-label={t('Show guide','Rehberi aç')}
                aria-expanded={showGuide}
            >
                <IconHelp size={15} />
            </button>

            {/* Guided Tour Toggle */}
            {totalNodes > 0 && (
                <button
                    onClick={() => onToggleTutorial && onToggleTutorial()}
                    className={`sim-btn sim-btn-tour ${showTutorial ? 'active' : ''}`}
                    title={t('Toggle Guided Tour Checklist','Gezi rehberini aç/kapat')}
                    aria-label={t('Toggle Guided Tour Checklist','Gezi rehberini aç/kapat')}
                    aria-expanded={showTutorial}
                >
                    <IconGhost size={15} />
                </button>
            )}


            {/* Guide Popover */}
            {showGuide && (
                <div className="sim-guide" ref={guideRef}>
                    <button className="sim-guide-close" onClick={() => setShowGuide(false)} aria-label={t('Close guide (Press Esc)','Rehberi kapat (Esc)')} title={t('Close guide (Press Esc)','Rehberi kapat (Esc)')}><IconClose size={13} /></button>
                    <h4 className="sim-guide-title">Ghost Runner</h4>
                    <p>{t('Ghost Runner walks through your call graph without executing your code.', 'Ghost Runner kodunu çalıştırmadan çağrı haritanı gezdirir.')}</p>
                    <ul>
                        <li><strong>{t('Strategies','Stratejiler')}</strong> · {t('Start at entry points, follow busy hubs, or visit one file at a time.', 'Girişlerden, yoğun bağlantılardan veya dosya sırasından başla.')}</li>
                        <li><strong>{t('Explore','Keşfet')}</strong> · {t('Choose a callee with a number key, or use Auto to continue.', 'Sayı tuşuyla bir çağrı seç veya otomatik devam et.')}</li>
                        <li><strong>{t('Trail','İz')}</strong> · {t('The last four symbols stay highlighted.', 'Son dört sembol vurgulanır.')}</li>
                        <li><strong>{t('Progress','İlerleme')}</strong> · {t('Only the current page counts. Pause for a summary.', 'Yalnızca mevcut sayfa sayılır. Özet için duraklat.')}</li>
                    </ul>
                    <h4 className="sim-guide-title">{t('Code Analyzer','Kod çözümleyici')}</h4>
                    <p>{t('Python, JavaScript and TypeScript are parsed into an Abstract Syntax Tree. The map shows static calls. Runtime dispatch may be missing.', 'Python, JavaScript ve TypeScript dosyaları söz dizimi ağacına dönüştürülür. Statik çağrılar görünür. Çalışırken belirlenen çağrılar eksik kalabilir.')}</p>
                    <p>{t('File dependencies appear under Deps in the sidebar.', 'Dosya bağımlılıklarını yan menüden açabilirsin.')}</p>
                </div>
            )}

            <div className="sim-divider" />

            {/* Mode Toggle */}
            <div role="group" aria-label={t('Ghost mode','Tur modu')} className="sim-mode-group">
                {modeOptions.map(opt => (
                    <button
                        key={opt.value}
                        onClick={() => onModeChange && onModeChange(opt.value)}
                        className={`sim-mode-btn ${mode === opt.value ? 'active' : ''}`}
                        aria-pressed={mode === opt.value}
                        title={opt.value === 'auto' ? t('Ghost walks automatically','Tur otomatik ilerler') : t('You guide the ghost','Sonraki adımı sen seç')}
                        aria-label={opt.value === 'auto' ? t('Auto mode: Ghost walks automatically','Otomatik tur') : t('Explore mode: You guide the ghost','Keşfet · Adımları seç')}
                    >
                        <opt.Icon size={13} /> {opt.label}
                    </button>
                ))}
            </div>

            <div className="sim-divider" />

            {/* Play/Pause */}
            <button
                onClick={onToggle}
                className={`sim-btn ${isPlaying ? 'sim-btn-pause' : 'sim-btn-play'}`}
                title={isPlaying ? t('Pause','Duraklat') : t('Play','Oynat')}
                aria-label={isPlaying ? t('Pause simulation','Turu duraklat') : t('Play simulation','Turu başlat')}
                aria-pressed={isPlaying}
            >
                {isPlaying ? <IconPause size={14} /> : <IconPlay size={14} />}
            </button>

            {/* Reset */}
            <button
                onClick={onReset}
                className="sim-btn"
                title={t('Reset','Sıfırla')}
                aria-label={t('Reset simulation','Turu sıfırla')}
            >
                <IconReset size={15} />
            </button>

            <div className="sim-divider" />

            {/* Strategy Selector */}
            <div className="sim-strategy-wrapper" ref={strategyWrapperRef}>
                <button
                    onClick={() => setShowStrategyPicker(prev => !prev)}
                    className={`sim-strategy-btn ${showStrategyPicker ? 'active' : ''}`}
                    aria-label={t(`Traversal strategy: ${currentStrategy.label}. ${currentStrategy.hint}`, `Gezi biçimi ${currentStrategy.label}. ${currentStrategy.hint}`)}
                    aria-expanded={showStrategyPicker}
                    title={currentStrategy.hint}
                >
                    <currentStrategy.Icon size={14} /> {currentStrategy.label}
                </button>

                {showStrategyPicker && (
                    <div className="sim-strategy-picker">
                        {strategyOptions.map(opt => (
                            <button
                                key={opt.value}
                                onClick={() => {
                                    onStrategyChange && onStrategyChange(opt.value);
                                    setShowStrategyPicker(false);
                                }}
                                className={`sim-strategy-option ${strategy === opt.value ? 'active' : ''}`}
                                aria-pressed={strategy === opt.value}
                                aria-label={t(`${opt.label} strategy: ${opt.hint}`, `${opt.label}. ${opt.hint}`)}
                            >
                                <opt.Icon className="sim-strategy-icon" size={16} />
                                <span className="sim-strategy-label">{opt.label}</span>
                                <span className="sim-strategy-hint">{opt.hint}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div className="sim-divider" />

            {/* Speed Selector */}
            <div role="group" aria-label={t('Simulation speed','Tur hızı')} className="sim-speed-group">
                {speedOptions.map(opt => (
                    <button
                        key={opt.value}
                        onClick={() => onSpeedChange && onSpeedChange(opt.value)}
                        className={`sim-speed ${speed === opt.value ? 'active' : ''}`}
                        aria-pressed={speed === opt.value}
                        aria-label={t(`Set simulation speed to ${opt.label}`, `Tur hızı ${opt.label}`)}
                    >
                        {opt.label}
                    </button>
                ))}
            </div>

            <div className="sim-divider" />

            {/* Progress + Step Counter */}
            <div className="sim-progress" aria-live="polite">
                <div
                    className="sim-progress-bar"
                    role="progressbar"
                    aria-valuenow={coveragePercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t('Simulation coverage progress','Tur ilerlemesi')}
                >
                    <div
                        className="sim-progress-fill"
                        style={{ width: `${coveragePercent}%` }}
                    />
                </div>
                <span className="sim-progress-text">
                    {visitedCount}/{totalNodes} <span className="sim-progress-pct">({coveragePercent}%)</span>
                </span>
            </div>

            <div className="sim-divider" />

            {/* Step Counter */}
            <div className="sim-step" aria-live="polite">
                {t('Step','Adım')} <strong>{stepCount}</strong>
            </div>

            {/* Current Node Label */}
            {currentLabel && (
                <>
                    <div className="sim-divider" />
                    <div className="sim-current" aria-live="polite">
                        <IconGhost size={13} /> {currentLabel}
                    </div>
                </>
            )}

            {/* Explore mode hint */}
            {mode === 'explore' && isPlaying && !currentLabel && (
                <>
                    <div className="sim-divider" />
                    <div className="sim-explore-hint" aria-live="polite">
                        {t('Press Play to start exploring...', 'Keşfetmek için oynata bas.')}
                    </div>
                </>
            )}
        </div>
    );
};

// PERFORMANCE OPTIMIZATION (Bolt):
// Wrap SimulationControls in React.memo() to prevent it from re-rendering
// unnecessarily on every tick when its static/primitive props don't change,
// reducing React render overhead during high-frequency simulation steps.
export default React.memo(SimulationControls);
