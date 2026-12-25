import { useState } from 'react';
import { MessageSquareText, Send, Star } from 'lucide-react';
import Button from '../ui/Button.jsx';
import { Textarea } from '../ui/Input.jsx';
import { api, getErrorMessage, getFieldErrors } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { cn, formatDateTime } from '../../lib/format.js';

export function StarRating({ value = 0, size = 'md', className }) {
  const numeric = Math.max(0, Math.min(5, Number(value) || 0));
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-6 w-6' : 'h-4 w-4';
  return (
    <span
      className={cn('inline-flex items-center gap-0.5', className)}
      role="img"
      aria-label={`${numeric} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={cn(
            iconClass,
            star <= Math.round(numeric)
              ? 'fill-amber-400 text-amber-500'
              : 'fill-transparent text-slate-300',
          )}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export default function TokenFeedbackPanel({ token, readOnly = false, onSubmitted }) {
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [commentError, setCommentError] = useState('');

  if (!token) return null;

  if (token.feedback) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-navy-900">Customer feedback</h3>
          </div>
          <div className="flex items-center gap-2">
            <StarRating value={token.feedback.rating} />
            <span className="text-xs font-semibold text-amber-800">
              {token.feedback.rating}/5
            </span>
          </div>
        </div>
        {token.feedback.comment ? (
          <p className="mt-3 whitespace-pre-line rounded-xl bg-white/80 px-3 py-2.5 text-[13px] leading-5 text-ink-muted">
            “{token.feedback.comment}”
          </p>
        ) : (
          <p className="mt-2 text-xs text-ink-soft">No comment was added.</p>
        )}
        <p className="mt-2 text-[11px] text-ink-soft">
          Submitted {formatDateTime(token.feedback.createdAt)}
        </p>
      </div>
    );
  }

  if (token.status !== 'COMPLETED' || readOnly) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setCommentError('');
    if (rating < 1) {
      setError('Choose a star rating from 1 to 5 before submitting.');
      return;
    }
    setSubmitting(true);
    try {
      const trimmed = comment.trim();
      const response = await api.post(`/customer/tokens/${token.id}/feedback`, {
        rating,
        ...(trimmed ? { comment: trimmed } : {}),
      });
      toast.success('Feedback submitted', response.data.message);
      setRating(0);
      setComment('');
      onSubmitted?.(response.data.data.feedback);
    } catch (submitError) {
      const fieldErrors = getFieldErrors(submitError);
      if (fieldErrors.comment) setCommentError(fieldErrors.comment);
      const message = getErrorMessage(submitError, 'Your feedback could not be submitted.');
      setError(message);
      toast.error('Feedback not submitted', message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-surface-25 p-4">
      <div className="flex items-center gap-2">
        <MessageSquareText className="h-4 w-4 text-royal-700" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-navy-900">Rate your service</h3>
      </div>
      <p className="mt-1 text-[12px] leading-5 text-ink-soft">
        This token is completed. Share a quick rating to help us improve the service. Feedback can
        be submitted once per token.
      </p>

      <fieldset className="mt-3">
        <legend className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft">
          Star rating
        </legend>
        <div className="mt-1.5 flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => {
                setRating(star);
                setError('');
              }}
              className="rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-500"
              aria-label={`Rate ${star} out of 5 stars`}
              aria-pressed={rating === star}
            >
              <Star
                className={cn(
                  'h-7 w-7 transition-colors',
                  star <= rating
                    ? 'fill-amber-400 text-amber-500'
                    : 'fill-transparent text-slate-300 hover:text-amber-400',
                )}
                aria-hidden="true"
              />
            </button>
          ))}
          <span className="ml-2 text-xs font-medium text-ink-soft" aria-live="polite">
            {rating ? `${rating} / 5` : 'Select a rating'}
          </span>
        </div>
      </fieldset>

      <div className="mt-3">
        <Textarea
          label="Comment (optional)"
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Tell us about your experience at the counter…"
          error={commentError}
          hint={`${comment.length}/1000 characters`}
          disabled={submitting}
        />
      </div>

      {error && (
        <p className="mt-2 text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      )}

      <div className="mt-3 flex items-center justify-end">
        <Button type="submit" size="sm" loading={submitting} disabled={rating < 1}>
          <Send className="h-3.5 w-3.5" /> Submit feedback
        </Button>
      </div>
    </form>
  );
}
