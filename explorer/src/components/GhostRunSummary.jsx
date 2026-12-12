import { useLocale } from '../i18n/locale';
import React, { memo, useState, useEffect, useCallback } from 'react';

const GhostRunSummary = ({ runSummary, isPlaying }) => {
    const {t}=useLocale();
    const [isDismissed, setIsDismissed] = useState(false);
    const [isRendered, setIsRendered] = useState(false);

    // Show summary only when paused and there's data
    const shouldShow = !isPlaying && runSummary && runSummary.visitedCount > 0;

    const handleClose = useCallback(() => {
        setIsDismissed(true);
        setTimeout(() => {
            setIsRendered(false);
        }, 250);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (e.ctrlKey || e.metaKey || e.altKey) return;
                if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
                handleClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleClose]);

    useEffect(() => {
        let activeTimer;
        let activeTransitionTimer;

        if (shouldShow) {
            activeTimer = setTimeout(() => {
                setIsDismissed(false);
                setIsRendered(true);
            }, 0);
        } else {
            activeTimer = setTimeout(() => {
                setIsDismissed(true);
                activeTransitionTimer = setTimeout(() => {
                    setIsRendered(false);
                }, 250);
            }, 0);
        }

        return () => {
            clearTimeout(activeTimer);
            clearTimeout(activeTransitionTimer);
        };
    }, [shouldShow]);

    if (!isRendered) return null;

    const {
        visitedCount,
        totalNodes,
        filesVisited,
        mostConnected,
        unvisitedEntries = [],
        guidedTourComplete,
        recentSteps = [],
    } = runSummary || {};
    const coveragePercent = totalNodes > 0 ? Math.round((visitedCount / totalNodes) * 100) : 0;


    return (
        <div 
            className={`ghost-run-summary ${isDismissed ? 'dismissed' : ''}`} 
            role="status" 
            aria-label={t('Ghost runner summary','Tur özeti')}
        >
            <button 
                className="ghost-summary-close-btn" 
                onClick={handleClose}
                aria-label={t('Close summary (Press Esc)','Özeti kapat (Esc)')}
                title={t('Close summary (Press Esc)','Özeti kapat (Esc)')}
            >
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
            </button>

            <h4 className="ghost-summary-title">{t('Run summary','Tur özeti')}</h4>
            {guidedTourComplete ? (
                <p className="ghost-summary-tour-done" role="status">
                    {t('Guided tour complete. Review your recent steps below.', 'Rehberli tur tamamlandı. Son adımlarını aşağıdan inceleyebilirsin.')}
                </p>
            ) : null}
            <div className="ghost-summary-stats">
                <span className="ghost-summary-stat">
                    <strong>{visitedCount}</strong> {t('of','/')} <strong>{totalNodes}</strong> {t('code nodes visited','düğüm gezildi')} (
                    {coveragePercent}% {t('coverage','tamamlandı')})
                </span>
                <span className="ghost-summary-stat">
                    <strong>{filesVisited}</strong> {t('distinct files touched','farklı dosya')}
                </span>
                {mostConnected && (
                    <span className="ghost-summary-stat">
                        {t('Busiest hub','En bağlı düğüm')} · <strong>{mostConnected.label}</strong> ({mostConnected.degree} {t('edges','bağlantı')})
                    </span>
                )}
            </div>
            {recentSteps.length > 0 && (
                <div className="ghost-summary-steps" aria-label={t('Last visited nodes this run','Son ziyaret edilen düğümler')}>
                    <h5 className="ghost-summary-subhead">{t('Where you just were','Son duraklar')}</h5>
                    <ol className="ghost-summary-step-list">
                        {recentSteps.map(entry => (
                            <li key={`${entry.step}-${entry.label}`}>
                                <span className="ghost-summary-step-num">{t('Step','Adım')} {entry.step}</span>
                                <span className="ghost-summary-step-name">{entry.label}</span>
                            </li>
                        ))}
                    </ol>
                </div>
            )}
            {unvisitedEntries.length > 0 && (
                <div className="ghost-summary-entries">
                    {t('Entry points not visited this run','Ziyaret edilmeyen girişler')} · {unvisitedEntries.join(', ')}
                </div>
            )}
        </div>
    );
};

// Wrap GhostRunSummary in memo() to prevent unnecessary re-renders
export default memo(GhostRunSummary);
