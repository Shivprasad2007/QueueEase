export const QR_ALLOWED_STATUSES = Object.freeze(['WAITING', 'CALLED']);

/**
 * Single QR eligibility policy shared by customer generation/validation and
 * staff scanning.
 *
 * Rules:
 * - Only WAITING and CALLED tokens are eligible.
 * - The token must belong to today's queue.
 * - WAITING tokens require an OPEN queue and an active service.
 * - CALLED tokens are exempt from queue/service state (they are already being
 *   served) but must be assigned to a serving counter.
 */
export function evaluateQrEligibility({
  status,
  queueIsToday,
  queueStatus,
  serviceIsActive,
  servingCounterId = null,
}) {
  if (!QR_ALLOWED_STATUSES.includes(status)) {
    return { eligible: false, reason: 'INELIGIBLE_STATUS', status };
  }
  if (!Number(queueIsToday)) {
    return { eligible: false, reason: 'STALE_QUEUE', status };
  }
  if (status === 'WAITING') {
    if (queueStatus !== 'OPEN') {
      return { eligible: false, reason: 'QUEUE_NOT_OPEN', status };
    }
    if (!Number(serviceIsActive)) {
      return { eligible: false, reason: 'SERVICE_INACTIVE', status };
    }
  }
  if (status === 'CALLED' && !Number(servingCounterId)) {
    return { eligible: false, reason: 'UNASSIGNED_TOKEN', status };
  }
  return { eligible: true, reason: null, status };
}
