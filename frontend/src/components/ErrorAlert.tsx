export interface ErrorAlertProps {
  message: string | null;
  className?: string;
}

export function ErrorAlert({ message, className = '' }: ErrorAlertProps) {
  if (!message) {
    return null;
  }

  return (
    <div
      role="alert"
      className={`rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 ${className}`.trim()}
    >
      {message}
    </div>
  );
}
