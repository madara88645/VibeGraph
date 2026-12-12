import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  memo,
  forwardRef,
  useImperativeHandle,
} from 'react';
import {
  FileArchive,
  FileCode2,
  FileJson,
  Folder,
  FolderOpen,
  LoaderCircle,
  Play,
  Upload,
  X,
} from 'lucide-react';
import Dialog from '../workspace/Dialog';
import { useLocale } from '../i18n/locale';
import { useToast } from '../hooks/useToast';
import { DEFAULT_AI_CONFIG } from '../utils/aiClient';
import { readDroppedEntries } from '../utils/readDroppedEntries';
import { isUploadSource, SOURCE_EXTENSIONS } from '../utils/uploadFilter';

const EMPTY_GRAPH_MESSAGE = 'No analyzable code found. Try a Python, JavaScript, or TypeScript project.';
const NETWORK_ERROR_MESSAGE = 'Backend is not reachable. Start the backend or check deployment.';
const DEFAULT_UPLOAD_LIMITS = DEFAULT_AI_CONFIG.uploadLimits;

function formatUploadLimit(byteCount) {
  const megabytes = byteCount / (1024 * 1024);
  return Number.isInteger(megabytes) ? `${megabytes} MB` : `${megabytes.toFixed(1)} MB`;
}

function normalizeUploadLimits(uploadLimits) {
  return {
    maxTotalBytes:
      Number.isFinite(uploadLimits?.maxTotalBytes) && uploadLimits.maxTotalBytes > 0
        ? uploadLimits.maxTotalBytes
        : DEFAULT_UPLOAD_LIMITS.maxTotalBytes,
    maxPerFileBytes:
      Number.isFinite(uploadLimits?.maxPerFileBytes) && uploadLimits.maxPerFileBytes > 0
        ? uploadLimits.maxPerFileBytes
        : DEFAULT_UPLOAD_LIMITS.maxPerFileBytes,
  };
}

function getTotalUploadSize(files) {
  let total = 0;
  for (let i = 0; i < files.length; i++) {
    total += Number(files[i]?.size) || 0;
  }
  return total;
}

function buildWarningToastMessage(warnings) {
  if (!Array.isArray(warnings) || warnings.length === 0) {
    return '';
  }

  const [firstWarning, ...remainingWarnings] = warnings;
  if (remainingWarnings.length === 0) {
    return `Project analyzed with warnings: ${firstWarning}`;
  }

  const lastWarning = remainingWarnings[remainingWarnings.length - 1];
  if (typeof lastWarning === 'string' && /^\(\d+ more skipped files\)$/.test(lastWarning.trim())) {
    return `Project analyzed with warnings: ${firstWarning} ${lastWarning}`;
  }

  return `Project analyzed with warnings: ${firstWarning} (+${remainingWarnings.length} more skipped files)`;
}

function buildSkippedFilesToastMessage(skippedCount) {
  const noun = skippedCount === 1 ? 'file' : 'files';
  return `Skipped ${skippedCount} ${noun} (.git, node_modules, .env and similar) — they aren't analyzed.`;
}

async function readUploadError(response) {
  try {
    const payload = await response.json();
    if (typeof payload?.detail === 'string') {
      return payload.detail;
    }
  } catch {
    // Fall back to the status text below when the backend sends no JSON body.
  }

  return response.statusText || `HTTP ${response.status}`;
}

function getUploadErrorMessage(error) {
  if (error instanceof TypeError && /failed to fetch|network/i.test(error.message)) {
    return NETWORK_ERROR_MESSAGE;
  }
  return error?.message || 'Unknown upload error.';
}

function validateGraphResult(result) {
  if (!Array.isArray(result?.nodes) || !Array.isArray(result?.edges)) {
    throw new Error('Analysis completed but graph data is missing.');
  }

  if (result.nodes.length === 0) {
    throw new Error(EMPTY_GRAPH_MESSAGE);
  }

  return result;
}

const ProjectUpload = forwardRef(
  ({ onUploadSuccess, uploadLimits, onClearDemo, onLoadDemo, isDemoLoading, onImport }, ref) => {
    const showToast = useToast();
    const { t } = useLocale();
    const sourceInputRef = useRef(null);
    const [problem, setProblem] = useState('');
    const limits = normalizeUploadLimits(uploadLimits);
    const message = useCallback(
      (detail) => {
        const reason =
          detail === EMPTY_GRAPH_MESSAGE
            ? t(detail, 'Python, JavaScript veya TypeScript kaynak dosyası bulunamadı.')
            : detail === NETWORK_ERROR_MESSAGE
              ? t(detail, 'Sunucuya ulaşılamadı. Bağlantını kontrol et.')
              : detail;
        const text = t('Upload failed: ', 'Yükleme başarısız. ') + reason;
        setProblem(text);
        showToast(text, 'error');
      },
      [t, showToast],
    );
    const open = useCallback(() => {
      setProblem('');
      setIsModalOpen(true);
    }, []);

    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef(null);
    const zipInputRef = useRef(null);

    useImperativeHandle(ref, () => ({ openModal: open }), [open]);

    const prevIsDemoLoading = useRef(isDemoLoading);
    useEffect(() => {
      if (prevIsDemoLoading.current && !isDemoLoading && isModalOpen) {
        setIsModalOpen(false);
      }
      prevIsDemoLoading.current = isDemoLoading;
    }, [isDemoLoading, isModalOpen]);

    const handleDragOver = useCallback((e) => {
      e.preventDefault();
      e.stopPropagation();
    }, []);

    const handleDragEnter = useCallback((e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
    }, []);

    const uploadFiles = useCallback(
      async (files, getPath) => {
        if (!files || files.length === 0) return;

        // A lone .zip is unpacked and checked by the backend, so it is sent as-is.
        const isSingleZip = files.length === 1 && getPath(files[0]).toLowerCase().endsWith('.zip');
        const uploadableFiles = isSingleZip
          ? Array.from(files)
          : Array.from(files).filter((file) => isUploadSource(getPath(file)));
        const skippedFileCount = files.length - uploadableFiles.length;

        if (uploadableFiles.length === 0) {
          message(EMPTY_GRAPH_MESSAGE);
          if (fileInputRef.current) fileInputRef.current.value = '';
          if (zipInputRef.current) zipInputRef.current.value = '';
          return;
        }

        const effectiveUploadLimits = normalizeUploadLimits(uploadLimits);
        if (getTotalUploadSize(uploadableFiles) > effectiveUploadLimits.maxTotalBytes) {
          const maximum = formatUploadLimit(effectiveUploadLimits.maxTotalBytes);
          message(
            t(
              `Upload too large. Max total upload size is ${maximum}.`,
              `Dosyalar çok büyük. Üst sınır ${maximum}.`,
            ),
          );
          if (fileInputRef.current) fileInputRef.current.value = '';
          if (zipInputRef.current) zipInputRef.current.value = '';
          return;
        }

        setProblem('');
        setIsAnalyzing(true);
        const formData = new FormData();

        for (let i = 0; i < uploadableFiles.length; i++) {
          const file = uploadableFiles[i];
          formData.append('files', file, getPath(file));
        }

        try {
          const response = await fetch('/api/upload-project', {
            method: 'POST',
            body: formData,
            signal: AbortSignal.timeout(120000),
          });

          if (!response.ok) {
            throw new Error(await readUploadError(response));
          }

          const result = validateGraphResult(await response.json());
          onClearDemo?.();
          if (onUploadSuccess) onUploadSuccess(result);
          setIsModalOpen(false);
          if (skippedFileCount > 0) {
            showToast(
              t(
                buildSkippedFilesToastMessage(skippedFileCount),
                `Analize girmeyen ${skippedFileCount} dosya tarayıcıda bırakıldı.`,
              ),
              'info',
            );
          }
          const warningToastMessage = buildWarningToastMessage(result.warnings);
          if (warningToastMessage) {
            showToast(t(warningToastMessage, `Analiz uyarısı • ${result.warnings[0]}`), 'info');
          }
          showToast(t('Project analyzed successfully!', 'Proje analiz edildi.'), 'success');
        } catch (error) {
          message(
            error.name === 'TimeoutError'
              ? t(
                  'The server took too long. Try a smaller folder.',
                  'Sunucu yanıt vermedi. Daha küçük bir klasör dene.',
                )
              : getUploadErrorMessage(error),
          );
        } finally {
          setIsAnalyzing(false);
          // Reset input so the same folder can be uploaded again if needed.
          if (fileInputRef.current) fileInputRef.current.value = '';
          if (zipInputRef.current) zipInputRef.current.value = '';
        }
      },
      [onClearDemo, onUploadSuccess, showToast, uploadLimits, message, t],
    );

    const handleDragLeave = useCallback((e) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
    }, []);

    const handleDrop = useCallback(
      async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);

        // DataTransferItemList is only readable during the drop event, so take
        // every entry before the first await.
        const entries = Array.from(e.dataTransfer.items ?? [], (item) => item.webkitGetAsEntry?.() ?? null);

        if (entries.some((entry) => entry?.isDirectory)) {
          // dataTransfer.files only holds an empty File per dropped folder, so
          // read folders through their entries. A drop that contains a folder is
          // treated as a project: loose files next to it (e.g. everything
          // selected inside a project root) are uploaded too, at their own name.
          setIsAnalyzing(true);
          let dropped;
          try {
            dropped = await readDroppedEntries(entries.filter(Boolean));
          } catch {
            message(
              t(
                'Could not read the dropped folder. Try Browse Folder instead.',
                'Klasör okunamadı. Klasör seç düğmesini kullan.',
              ),
            );
            return;
          } finally {
            setIsAnalyzing(false);
          }

          if (dropped.length === 0) {
            message(EMPTY_GRAPH_MESSAGE);
            return;
          }

          const paths = new Map(dropped.map(({ file, path }) => [file, path]));
          await uploadFiles(
            dropped.map(({ file }) => file),
            (file) => paths.get(file),
          );
          return;
        }

        const files = e.dataTransfer.files;
        if (!files?.length) {
          message(EMPTY_GRAPH_MESSAGE);
          return;
        }
        await uploadFiles(files, (file) => file.webkitRelativePath || file.name);
      },
      [uploadFiles, t, message],
    );

    const handleUpload = async (event) => {
      const files = event.target.files;
      if (!files || files.length === 0) return; // Native file dialog handles empty selections gracefully

      const selection = Array.from(files);
      event.target.value = '';
      await uploadFiles(selection, (file) => file.webkitRelativePath || file.name);
    };

    const busy = isAnalyzing || isDemoLoading;
    const closeLabel = isAnalyzing
      ? t('Cannot close while analyzing project', 'Proje incelenirken kapatılamaz')
      : t('Close Upload Modal (Press Esc)', 'Yüklemeyi kapat (Esc)');
    const folderLabel = t('Select a project folder', 'Proje klasörü seç');
    const zipLabel = t('Browse ZIP', 'ZIP seç');
    const fileLabel = t('Source files', 'Kod dosyaları');
    const uploadLabel = t('Upload new project for analysis', 'Analiz için yeni proje yükle');
    return (
      <div className="project-upload-container">
        <button
          className="upload-btn"
          onClick={open}
          title={uploadLabel}
          aria-label={t('Upload Project', 'Proje yükle')}
        >
          <Folder size={16} />
          {t('Upload Project', 'Proje yükle')}
        </button>
        {isModalOpen && (
          <Dialog
            titleId="upload-title"
            className="upload-modal-overlay"
            locked={!!busy}
            onDismiss={() => setIsModalOpen(false)}
          >
            <header className="panel-title">
              <FolderOpen size={19} />
              <h2 id="upload-title">{t('Upload your project', 'Projeni yükle')}</h2>
              <button
                className="icon-btn"
                onClick={() => setIsModalOpen(false)}
                disabled={busy}
                aria-label={closeLabel}
                title={closeLabel}
              >
                <X size={17} />
              </button>
            </header>
            <div className="upload-body">
              {isAnalyzing ? (
                <div className="upload-drop" role="status">
                  <LoaderCircle className="spin" size={25} />
                  <strong>{t('Analyzing project…', 'Proje inceleniyor…')}</strong>
                  <span>
                    {t(
                      'Finding definitions and following calls across files.',
                      'Tanımlar ve dosyalar arası çağrılar bulunuyor.',
                    )}
                  </span>
                </div>
              ) : (
                <>
                  <button
                    className={`upload-drop ${isDragging ? 'dragging' : ''}`}
                    disabled={busy}
                    title={folderLabel}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                  >
                    <Upload size={22} />
                    <strong>
                      {isDragging
                        ? t('Drop to upload', 'Yüklemek için bırak')
                        : t(
                            'Drop a folder, source files or a ZIP',
                            'Bir klasör, kaynak dosyaları veya ZIP sürükle',
                          )}
                    </strong>
                    <span>Python · JavaScript · TypeScript</span>
                  </button>
                  <input
                    hidden
                    ref={fileInputRef}
                    multiple
                    type="file"
                    webkitdirectory=""
                    directory=""
                    aria-label={folderLabel}
                    onChange={handleUpload}
                  />
                  <input
                    hidden
                    ref={zipInputRef}
                    type="file"
                    accept=".zip"
                    aria-label={zipLabel}
                    onChange={handleUpload}
                  />
                  <input
                    hidden
                    ref={sourceInputRef}
                    type="file"
                    multiple
                    accept={SOURCE_EXTENSIONS.join(',')}
                    aria-label={fileLabel}
                    onChange={handleUpload}
                  />
                  <div className="upload-pickers">
                    <button
                      className="vg-button primary"
                      disabled={busy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Folder size={15} />
                      {t('Browse Folder', 'Klasör seç')}
                    </button>
                    <button
                      className="vg-button"
                      disabled={busy}
                      onClick={() => zipInputRef.current?.click()}
                    >
                      <FileArchive size={15} />
                      {zipLabel}
                    </button>
                    <button
                      className="vg-button"
                      disabled={busy}
                      onClick={() => sourceInputRef.current?.click()}
                    >
                      <FileCode2 size={15} />
                      {fileLabel}
                    </button>
                  </div>
                  {problem && (
                    <p className="upload-problem" role="alert">
                      {problem}
                    </p>
                  )}
                  <p>
                    {t(
                      'Remove secrets first. This server temporarily stores source files or the full ZIP. The last map stays in this browser until you clear or replace it.',
                      'Önce gizli bilgileri çıkar. Sunucu kodu veya ZIP dosyasının tamamını geçici olarak saklar. Son harita, sen silene veya değiştirene kadar tarayıcıda kalır.',
                    )}
                  </p>
                  <small>
                    {formatUploadLimit(limits.maxTotalBytes)} {t('total', 'toplam')} ·{' '}
                    {formatUploadLimit(limits.maxPerFileBytes)} {t('per source file', 'dosya başına')}
                  </small>
                </>
              )}
            </div>
            {!isAnalyzing && (onLoadDemo || isDemoLoading || onImport) && (
              <footer className="upload-alternatives">
                {onImport && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      setIsModalOpen(false);
                      onImport();
                    }}
                  >
                    <FileJson size={16} />
                    {t('Open local snapshot', 'Yerel harita aç')}
                  </button>
                )}
                {(onLoadDemo || isDemoLoading) && (
                  <button onClick={() => onLoadDemo?.()} disabled={busy}>
                    <Play size={15} />
                    {isDemoLoading
                      ? t('Loading demo…', 'Örnek yükleniyor…')
                      : t('Try with a Demo Project', 'Örnek projeyi dene')}
                  </button>
                )}
              </footer>
            )}
          </Dialog>
        )}
      </div>
    );
  },
);

export default memo(ProjectUpload);
