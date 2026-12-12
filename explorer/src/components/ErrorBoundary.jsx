import React from 'react';
import { Locale } from '../i18n/locale';

class ErrorBoundary extends React.Component {
  static contextType = Locale;

  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      const { t } = this.context;
      return (
        <div
          role="alert"
          aria-atomic="true"
          style={{
            padding: '2rem',
            textAlign: 'center',
            color: 'var(--color-text-secondary, #a7b4c8)',
            background: 'var(--color-bg, #080a0f)',
            minHeight: '200px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '1rem',
          }}
        >
          <h2 style={{ color: 'var(--color-text-primary, #e9eef7)' }}>
            {t('Something went wrong', 'Bir sorun oluştu')}
          </h2>
          <p>
            {this.state.error?.message || t('An unexpected error occurred.', 'Beklenmeyen bir hata oluştu.')}
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{
              padding: '0.5rem 1.5rem',
              borderRadius: '8px',
              border: '1px solid var(--color-accent-ice, #7dd3fc)',
              background: 'transparent',
              color: 'var(--color-accent-ice, #7dd3fc)',
              cursor: 'pointer',
              fontSize: '0.9rem',
            }}
          >
            {t('Try Again', 'Tekrar dene')}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
