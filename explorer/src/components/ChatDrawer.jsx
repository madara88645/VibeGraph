import React, { useCallback, useEffect, useRef, useState } from 'react';
import SafeMarkdown from './SafeMarkdown';

import {
  buildAiHeaders,
  ensureAiReady,
  fetchAiJson,
  fetchWithTimeout,
  getFriendlyAiErrorMessage,
} from '../utils/aiClient';
import { buildNodeGroundingContext } from '../utils/graphContext';
import { buildNodeCodeContext } from '../utils/nodeMetadata';
import { consumeSseChunk } from '../utils/sse';
import { useLatestRequestGuard } from '../hooks/useLatestRequestGuard';
import { useLocale } from '../i18n/locale';
import { buildBrief } from '../workspace/brief';
import { indexGraph } from '../workspace/graph';
import { IconChat, IconClose } from './icons';

const MISSING_KEY_MESSAGE = 'Open AI Settings and add your OpenRouter key before starting a chat.';

const NO_NODE_MESSAGE =
  'Pick a function or class on the graph first so answers use real code from your project.';

const DEMO_FREEFORM_MESSAGE =
  'This demo uses saved answers. For live chat, upload your own project, then select a provider and add its API key in AI Settings.';

// Same cost behaviour, but never tell someone to add a key they already added:
// the demo answers from bundled content either way, so with a key configured
// the missing step is a project of their own, not the key (#569).
const DEMO_FREEFORM_MESSAGE_WITH_KEY =
  'The demo project answers from bundled sample content, so it never spends your credit. Upload your own project to chat about it live with your key.';

const NO_NODE_PLACEHOLDER = 'Select a node on the graph to ask…';
const CHAT_STREAM_TIMEOUT_MS = 45000;

const ChatSession = ({
  history,
  selectedNode,
  allNodes,
  allEdges,
  isOpen,
  onToggle,
  apiKey,
  provider = 'openrouter',
  providerName = 'OpenRouter',
  onAuthError,
  selectedModel,
  aiReady,
  onOpenAiSettings,
  isDemo = false,
  getCannedChats = () => [],
}) => {
  const nodeId = selectedNode?.id;
  const [messages, setMessages] = useState(() => history.get(nodeId) || []);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const { beginRequest, isLatestRequest, invalidateRequests } = useLatestRequestGuard();

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const focusTimer = setTimeout(() => inputRef.current?.focus(), 200);
      messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
      return () => clearTimeout(focusTimer);
    }
    // The drawer stays mounted when closed — it is hidden with a transform, not
    // unmounted — so a focused input keeps document.activeElement pointing at
    // content the user can no longer see. Global Escape handlers that skip
    // typing fields then swallow every later keypress, which is what left the
    // Code Panel impossible to close from the keyboard (#558).
    if (inputRef.current && document.activeElement === inputRef.current) {
      inputRef.current.blur();
    }
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    const handleKey = (e) => {
      if (e.key === 'Escape' && isOpen && !document.querySelector('dialog[open]')) {
        onToggle();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onToggle]);

  useEffect(() => invalidateRequests, [invalidateRequests]);
  const persistMessages = useCallback(
    (next) => {
      if (!nodeId) return;
      if (!history.has(nodeId) && history.size >= 40) history.delete(history.keys().next().value);
      history.set(nodeId, next.slice(-60));
    },
    [history, nodeId],
  );

  const { t, language } = useLocale();
  const keyMessage = t(
    MISSING_KEY_MESSAGE.replace('OpenRouter', providerName),
    `Sohbet için ayarlara ${providerName} anahtarını ekle.`,
  );

  const sendCannedChat = useCallback(
    (qa) => {
      const next = [
        ...messages,
        { role: 'user', content: qa.question },
        { role: 'assistant', content: qa.answer },
      ];
      setMessages(next);
      persistMessages(next);
    },
    [messages, persistMessages],
  );

  const sendMessage = useCallback(
    async (overrideText) => {
      const rawText = typeof overrideText === 'string' && overrideText.trim() ? overrideText : inputText;
      const text = rawText.trim();
      if (!text || loading) {
        return;
      }

      if (isDemo) {
        const next = [
          ...messages,
          { role: 'user', content: text },
          {
            role: 'assistant',
            content: aiReady
              ? t(
                  DEMO_FREEFORM_MESSAGE_WITH_KEY,
                  'Örnek projede hazır yanıtları gösteriyoruz. Kredi harcanmaz. Kendi soruların için projeni yükle.',
                )
              : t(
                  DEMO_FREEFORM_MESSAGE,
                  'Örnekte hazır yanıtlar kullanılır. Canlı sohbet için projeni yükle ve YZ ayarlarından bir sağlayıcı seç.',
                ),
          },
        ];
        setMessages(next);
        persistMessages(next);
        setInputText('');
        return;
      }

      if (!ensureAiReady(aiReady, onOpenAiSettings, keyMessage)) {
        const promptMessages = [
          ...messages,
          { role: 'user', content: text },
          { role: 'assistant', content: keyMessage },
        ];
        setMessages(promptMessages);
        persistMessages(promptMessages);
        setInputText('');
        return;
      }

      if (!selectedNode?.id) {
        const promptMessages = [
          ...messages,
          { role: 'user', content: text },
          {
            role: 'assistant',
            content: t(
              NO_NODE_MESSAGE,
              'Kodun hakkında soru sorabilmek için önce grafikten bir fonksiyon veya sınıf seç.',
            ),
          },
        ];
        setMessages(promptMessages);
        setInputText('');
        return;
      }

      const requestId = beginRequest();
      const canApplyResponse = () => isLatestRequest(requestId);

      const userMsg = { role: 'user', content: text };
      const nextMessages = [...messages, userMsg];
      // Show the user's message immediately. The assistant reply is appended
      // once a response arrives; we intentionally do NOT insert an empty
      // assistant placeholder so the user bubble is never masked by an empty
      // markdown render (issue #436). While loading, the typing indicator is
      // driven off the trailing user message instead.
      setMessages(nextMessages);
      setInputText('');
      setLoading(true);

      // Keep the context specific to this symbol, bounded by the API's 4k
      // character limit. Full server-side paths and unrelated files stay out.
      const projectContext = buildBrief(indexGraph(allNodes || [], allEdges || []), selectedNode.id, {
        task: 'chat',
        budget: 700,
        language,
      }).text.slice(0, 3500);

      const nodeContext = buildNodeCodeContext(selectedNode);
      const requestBody = {
        node_id: selectedNode?.id || null,
        ...nodeContext,
        file_path: nodeContext.file_path || null,
        project_context: projectContext,
        question: text,
        history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 3900) })),
        model: selectedModel || null,
        ...buildNodeGroundingContext({
          nodeId: selectedNode?.id || null,
          allNodes,
          allEdges,
        }),
      };

      try {
        const response = await fetchWithTimeout(
          '/api/chat/stream',
          {
            method: 'POST',
            headers: buildAiHeaders(apiKey, { provider, language }),
            body: JSON.stringify(requestBody),
          },
          CHAT_STREAM_TIMEOUT_MS,
        );

        if (!response.ok && response.status && ![404, 405, 501].includes(response.status)) {
          const payload = await response.json().catch(() => ({}));
          const error = new Error(payload.detail || `Chat request failed (${response.status})`);
          error.status = response.status;
          throw error;
        }
        if (!response.ok || !response.body) {
          const fallbackData = await fetchAiJson('/api/chat', {
            apiKey,
            provider,
            language,
            body: requestBody,
          });
          const aiContent =
            fallbackData.answer ||
            fallbackData.response ||
            fallbackData.message ||
            t('No response.', 'Yanıt gelmedi.');
          const updatedMessages = [...nextMessages, { role: 'assistant', content: aiContent }];
          if (canApplyResponse()) {
            setMessages(updatedMessages);
            persistMessages(updatedMessages);
          }
        } else {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let streamDone = false;
          let assistantContent = '';

          while (true) {
            const { done, value } = await reader.read();
            if (!canApplyResponse()) {
              return;
            }
            if (done) {
              break;
            }

            const chunk = decoder.decode(value, { stream: true });
            const parsed = consumeSseChunk(buffer, chunk);
            buffer = parsed.buffer;

            for (const eventData of parsed.events) {
              if (eventData === '[DONE]') {
                streamDone = true;
                break;
              }

              assistantContent += eventData;
              if (canApplyResponse()) {
                setMessages([...nextMessages, { role: 'assistant', content: assistantContent }]);
              }
            }

            if (streamDone) {
              break;
            }
          }

          if (!streamDone && buffer) {
            const parsed = consumeSseChunk(buffer, '\n\n');
            for (const eventData of parsed.events) {
              if (eventData === '[DONE]') {
                break;
              }
              assistantContent += eventData;
            }
          }

          // Append the assistant reply alongside the user message. If the
          // stream produced nothing, keep just the user message so an empty
          // response never wipes the user's question (issue #436).
          const finalMessages = assistantContent
            ? [...nextMessages, { role: 'assistant', content: assistantContent }]
            : nextMessages;
          if (canApplyResponse()) {
            setMessages(finalMessages);
            persistMessages(finalMessages);
          }
        }
      } catch (error) {
        if (!canApplyResponse()) {
          return;
        }
        const errorMessage =
          error?.status === 410 && language === 'tr'
            ? 'Kaynağın saklama süresi dolmuş. Sohbet için projeyi yeniden yükle.'
            : getFriendlyAiErrorMessage(
                error,
                t(
                  'Could not reach the backend. Is serve.py running?',
                  'Sunucuya ulaşılamadı. serve.py çalışıyor mu?',
                ),
              );
        if (error?.status === 401 || errorMessage.toLowerCase().includes('api key')) {
          onAuthError?.();
          onOpenAiSettings?.(errorMessage);
        }
        const updatedMessages = [
          ...nextMessages,
          {
            role: 'assistant',
            content: errorMessage,
          },
        ];
        setMessages(updatedMessages);
        persistMessages(updatedMessages);
      } finally {
        if (canApplyResponse()) {
          setLoading(false);
        }
      }
    },
    [
      aiReady,
      allNodes,
      allEdges,
      apiKey,
      provider,
      language,
      keyMessage,
      onAuthError,
      t,
      beginRequest,
      inputText,
      isDemo,
      isLatestRequest,
      loading,
      messages,
      onOpenAiSettings,
      persistMessages,
      selectedModel,
      selectedNode,
    ],
  );

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      sendMessage();
    }
  };

  const hasSelectedNode = Boolean(selectedNode?.id);
  const canSend = hasSelectedNode && !loading && Boolean(inputText.trim());
  const chatInputHelpId = 'chat-input-shortcuts';

  const sendDisabledReason = loading
    ? t('Waiting for AI response...', 'YZ yanıtı bekleniyor…')
    : !hasSelectedNode
      ? t('Select a graph node to send', 'Göndermek için düğüm seç')
      : !inputText.trim()
        ? t('Type a message to send', 'Göndermek için bir mesaj yaz')
        : t('Send message', 'Mesajı gönder');
  const sendButtonLabel = canSend ? t('Send message', 'Mesajı gönder') : sendDisabledReason;
  const showShortcutHint = hasSelectedNode && !loading;

  return (
    <>
      <button
        tabIndex={isOpen ? -1 : 0}
        className={`chat-fab ${isOpen ? 'hidden' : ''}`}
        onClick={onToggle}
        title={t('Open Chat', 'Sohbeti aç')}
        aria-label={t('Open Chat', 'Sohbeti aç')}
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
      </button>

      <div inert={!isOpen} className={`chat-drawer ${isOpen ? 'open' : ''}`}>
        <div className="chat-drawer-header">
          <div className="chat-drawer-title">
            <IconChat size={15} />
            <span>Vibe Chat</span>
          </div>
          {hasSelectedNode ? (
            <span className="chat-context-badge">
              {t('Asking about:', 'Seçilen')} <strong>{selectedNode.data?.label || selectedNode.id}</strong>
            </span>
          ) : (
            <span className="chat-context-badge chat-no-node-badge">
              {t('No node selected', 'Düğüm seçilmedi')}
            </span>
          )}
          <button
            className="chat-drawer-close"
            onClick={onToggle}
            title={t('Close Chat (Press Esc)', 'Sohbeti kapat (Esc)')}
            aria-label={t('Close Chat (Press Esc)', 'Sohbeti kapat (Esc)')}
          >
            <IconClose size={14} />
          </button>
        </div>

        <div className="chat-messages" role="log">
          {messages.length === 0 && !loading ? (
            <div className="chat-empty">
              {isDemo ? (
                <p className="chat-empty-lead">
                  {getCannedChats(nodeId).length
                    ? t(
                        'Choose a sample question below. Answers are saved with the demo and use no API credits.',
                        'Aşağıdan örnek bir soru seç. Hazır yanıtlar API kredisi kullanmaz.',
                      )
                    : t(
                        'Select a function or class on the graph to see example questions. Try create_step.',
                        'Örnek sorular için haritadan bir fonksiyon veya sınıf seç. create_step ile başlayabilirsin.',
                      )}
                </p>
              ) : !aiReady ? (
                <>
                  <p>{keyMessage}</p>
                  <button type="button" className="vg-button" onClick={() => onOpenAiSettings?.(keyMessage)}>
                    {t('Open AI Settings', 'YZ ayarlarını aç')}
                  </button>
                </>
              ) : selectedNode ? (
                <>
                  <p className="chat-empty-lead">
                    {t(
                      `Ask anything about "${selectedNode.data?.label || selectedNode.id}"...`,
                      `“${selectedNode.data?.label || selectedNode.id}” hakkında bir soru sor.`,
                    )}
                  </p>
                  <div className="chat-suggestions" aria-label={t('Suggested questions', 'Önerilen sorular')}>
                    {[
                      t('Explain what this does in plain English', 'Ne yaptığını sade bir dille açıkla'),
                      t(
                        'How is this used elsewhere in the project?',
                        'Projenin başka nerelerinde kullanılıyor?',
                      ),
                      t('What could go wrong here?', 'Burada ne ters gidebilir?'),
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="chat-suggestion"
                        onClick={() => sendMessage(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p className="chat-empty-lead">
                    {t(
                      'Select a function or class on the graph to chat about real code from your project.',
                      'Kendi kodun hakkında konuşmak için haritadan bir fonksiyon veya sınıf seç.',
                    )}
                  </p>
                  <ul
                    className="chat-empty-tips"
                    aria-label={t('How to select a node', 'Düğüm nasıl seçilir?')}
                  >
                    <li>{t('Click any node on the graph', 'Haritadan bir düğüme tıkla')}</li>
                    <li>{t('Or press Ctrl+K to search and jump to a node', 'Veya Ctrl+K ile düğüme git')}</li>
                    <li>
                      {t(
                        'Use Learn in the header for a guided study order',
                        'Bir çalışma sırası için üst menüden Öğren’i seç',
                      )}
                    </li>
                  </ul>
                </>
              )}
            </div>
          ) : null}

          {messages.map((msg, idx) => (
            <div key={idx} className={`chat-message chat-message-${msg.role}`}>
              <div className="chat-bubble">
                <span
                  style={{
                    position: 'absolute',
                    width: '1px',
                    height: '1px',
                    padding: 0,
                    margin: '-1px',
                    overflow: 'hidden',
                    clip: 'rect(0, 0, 0, 0)',
                    whiteSpace: 'nowrap',
                    borderWidth: 0,
                  }}
                >
                  {msg.role === 'user' ? t('You', 'Sen') : t('AI', 'YZ')}
                </span>
                {msg.role === 'assistant' ? (
                  <SafeMarkdown>{msg.content}</SafeMarkdown>
                ) : (
                  <span>{msg.content}</span>
                )}
              </div>
            </div>
          ))}

          {loading && messages[messages.length - 1]?.role === 'user' ? (
            <div className="chat-message chat-message-assistant">
              <div className="chat-bubble chat-typing">
                <span
                  style={{
                    position: 'absolute',
                    width: '1px',
                    height: '1px',
                    padding: 0,
                    margin: '-1px',
                    overflow: 'hidden',
                    clip: 'rect(0, 0, 0, 0)',
                    whiteSpace: 'nowrap',
                    borderWidth: 0,
                  }}
                >
                  {t('AI is typing...', 'YZ yazıyor…')}
                </span>
                <span className="typing-dot" aria-hidden="true" />
                <span className="typing-dot" aria-hidden="true" />
                <span className="typing-dot" aria-hidden="true" />
              </div>
            </div>
          ) : null}

          <div ref={messagesEndRef} />
        </div>

        {isDemo && getCannedChats(selectedNode?.id).length > 0 && (
          <div className="demo-chat-suggestions">
            {getCannedChats(selectedNode?.id).map((qa) => (
              <button
                key={qa.question}
                type="button"
                className="demo-chat-chip"
                onClick={() => sendCannedChat(qa)}
              >
                {qa.question}
              </button>
            ))}
          </div>
        )}

        <div className="chat-input-area">
          <label
            htmlFor="chat-input"
            style={{
              position: 'absolute',
              width: '1px',
              height: '1px',
              padding: '0',
              margin: '-1px',
              overflow: 'hidden',
              clip: 'rect(0, 0, 0, 0)',
              whiteSpace: 'nowrap',
              border: '0',
            }}
          >
            {t('Chat input', 'Sohbet mesajı')}
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            className="chat-input"
            placeholder={
              hasSelectedNode
                ? t('Ask a question...', 'Bir soru sor…')
                : t(NO_NODE_PLACEHOLDER, 'Soru sormak için haritadan bir düğüm seç…')
            }
            aria-label={t('Chat input', 'Sohbet mesajı')}
            aria-describedby={hasSelectedNode ? chatInputHelpId : undefined}
            value={inputText}
            onChange={(event) => setInputText(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={2000}
            rows={1}
          />
          {hasSelectedNode ? (
            <span
              id={chatInputHelpId}
              style={{
                position: 'absolute',
                width: '1px',
                height: '1px',
                padding: 0,
                margin: '-1px',
                overflow: 'hidden',
                clip: 'rect(0, 0, 0, 0)',
                whiteSpace: 'nowrap',
                borderWidth: 0,
              }}
            >
              {t(
                'Press Enter to send. Press Shift+Enter to add a new line.',
                'Göndermek için Enter, yeni satır için Shift+Enter tuşlarına bas.',
              )}
            </span>
          ) : null}
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            className="chat-send-wrapper"
            title={sendButtonLabel}
          >
            {showShortcutHint ? (
              <span
                aria-hidden="true"
                style={{
                  padding: '5px 8px',
                  borderRadius: '999px',
                  border: '1px solid var(--border-subtle)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: 'var(--text-muted)',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  letterSpacing: '0.01em',
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                Enter
              </span>
            ) : null}
            <span style={{ display: 'inline-flex' }} title={sendButtonLabel}>
              <button
                className="chat-send"
                onClick={sendMessage}
                disabled={!canSend}
                aria-label={sendButtonLabel}
              >
                <span aria-hidden="true">
                  {loading ? (
                    <span
                      className="vibe-spinner"
                      style={{ width: '16px', height: '16px', borderTopColor: 'var(--bg-panel)' }}
                    />
                  ) : (
                    <svg
                      aria-hidden="true"
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                    </svg>
                  )}
                </span>
              </button>
            </span>
          </span>
        </div>
      </div>
    </>
  );
};

// Keep conversations in memory for this project only.
function ChatDrawer(props) {
  const [history] = useState(() => new Map());
  return <ChatSession key={props.selectedNode?.id || 'empty'} {...props} history={history} />;
}

export default React.memo(ChatDrawer);
