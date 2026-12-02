interface InlineNoticeProps {
  message: string | null;
  type: 'success' | 'error' | 'info';
  onDismiss?: () => void;
}

export default function InlineNotice({ message, type, onDismiss }: InlineNoticeProps) {
  if (!message) return null;

  const isError = type === 'error';

  return (
    <div
      className={`inline-notice inline-notice-${type}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          className="notice-dismiss"
          onClick={onDismiss}
          aria-label="Zamknij komunikat"
        >
          &times;
        </button>
      )}
    </div>
  );
}