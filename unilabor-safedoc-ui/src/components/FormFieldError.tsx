import { AlertCircle } from 'lucide-react';

interface FormFieldErrorProps {
  id: string;
  message?: string;
}

export const FormFieldError = ({ id, message }: FormFieldErrorProps) => {
  if (!message) {
    return null;
  }

  return (
    <div
      id={id}
      role="alert"
      className="mt-2 flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-600/15"
    >
      <AlertCircle size={14} className="mt-0.5 shrink-0 text-rose-500" />
      <span>{message}</span>
    </div>
  );
};
