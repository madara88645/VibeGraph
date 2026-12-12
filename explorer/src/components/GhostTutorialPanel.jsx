import { useLocale } from '../i18n/locale';
import React, { memo, useState, useEffect, useCallback } from 'react';

import { IconCheck, IconDot, IconGhost } from './icons';

const phases = {
  press_play: ['Turu başlat', 'Çağrıları adım adım izlemek için oynata bas.', 'İlk düğümü ziyaret et'],
  take_steps: ['Kısa bir yol izle', 'Son dört adımın vurgusunu takip et.', 'En az dört adım ilerle'],
  spread_files: ['Dosyalar arasında gez', 'Haritada birden fazla dosya varsa diğer dosyaya giden bir çağrıyı izle.', 'İki farklı dosyadan düğüm ziyaret et'],
  pause_review: ['Özeti oku', 'Ziyaret ettiğin dosyaları ve son adımlarını kontrol et.', 'Turu duraklat'],
};

const GhostTutorialPanel = ({ ghostTutorial, stepSummaries = [], totalNodes, showTutorial = true, onClose }) => {
    const {t}=useLocale();
    const shouldShow = showTutorial && ghostTutorial && totalNodes > 0;

    const [isDismissed, setIsDismissed] = useState(!shouldShow);
    const [isRendered, setIsRendered] = useState(shouldShow);


    const handleClose = useCallback(() => {
        setIsDismissed(true);
        if (onClose) {
            onClose();
        } else {
            setTimeout(() => {
                setIsRendered(false);
            }, 250);
        }
    }, [onClose]);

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

    const {runState,currentPhase,acceptance,progressLabel,isComplete,phaseIndex,phasesTotal}=ghostTutorial || {};
    const [title,summary,action] = phases[currentPhase?.id] || [];


    return (
        <section
            className={`ghost-tutorial-panel ghost-tutorial-${runState} ${isDismissed ? 'dismissed' : ''}`}
            aria-label={t('Ghost Runner guided tour','Rehberli tur')}
        >
            <button 
                className="ghost-tutorial-close-btn" 
                onClick={handleClose}
                aria-label={t('Close guided tour (Press Esc)','Rehberi kapat (Esc)')}
                title={t('Close guided tour (Press Esc)','Rehberi kapat (Esc)')}
            >
                <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
            </button>

            <header className="ghost-tutorial-header">
                <span className="ghost-tutorial-badge" aria-hidden="true">
                    {isComplete ? <IconCheck size={15} /> : <IconGhost size={16} />}
                </span>
                <div>
                    <div className="ghost-tutorial-progress">{t(progressLabel,isComplete?'Rehberli tur tamamlandı':`Rehberli tur · ${phaseIndex+1}/${phasesTotal}`)}</div>
                    {isComplete ? (
                        <p className="ghost-tutorial-lead">
                            {t('You have walked the basics. Pause to read the recap below.', 'Temel adımları tamamladın. Duraklatıp özeti okuyabilirsin.')}
                        </p>
                    ) : (
                        <>
                            <h3 className="ghost-tutorial-title">{t(currentPhase?.title,title)}</h3>
                            <p className="ghost-tutorial-lead">{t(currentPhase?.summary,summary)}</p>
                        </>
                    )}
                </div>
            </header>

            {!isComplete && acceptance.length > 0 && (
                <ul className="ghost-tutorial-checklist" aria-label={t('Tour acceptance criteria','Tur görevleri')}>
                    {acceptance.map(item => (
                        <li key={item.id} className={item.met ? 'ghost-tutorial-check met' : 'ghost-tutorial-check'}>
                            {item.met
                                ? <IconCheck className="ghost-tutorial-check-icon" size={12} />
                                : <IconDot className="ghost-tutorial-check-icon" size={12} />}
                            {t(item.label,action)}
                        </li>
                    ))}
                </ul>
            )}

            {stepSummaries.length > 0 && (
                <div className="ghost-tutorial-steps">
                    <h4 className="ghost-tutorial-steps-title">{t('Recent ghost steps','Son adımlar')}</h4>
                    <ol className="ghost-tutorial-step-list" reversed>
                        {stepSummaries.map(entry => (
                            <li key={`${entry.step}-${entry.label}`}>
                                <span className="ghost-tutorial-step-num">{t('Step','Adım')} {entry.step}</span>
                                <span className="ghost-tutorial-step-label">{entry.label}</span>
                            </li>
                        ))}
                    </ol>
                </div>
            )}
        </section>
    );
};

export default memo(GhostTutorialPanel);
