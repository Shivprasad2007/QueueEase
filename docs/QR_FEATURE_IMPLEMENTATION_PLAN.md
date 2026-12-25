# QueueEase QR Feature Implementation Plan

## 1. Initial Project Findings

### Project Structure
- **Client**: React-based frontend with customer, staff, and admin dashboards
- **Server**: Node.js/Express backend with REST API and Socket.IO real-time updates
- **Database**: MySQL with comprehensive schema including tokens, queues, counters, services
- **Auth**: JWT-based authentication with role-based access control (CUSTOMER, STAFF, ADMIN)

### Existing QR Capability
- **Token Generation**: Complete workflow exists for generating digital tokens
- **Token Status Tracking**: Full lifecycle tracking (WAITING, CALLED, COMPLETED, CANCELLED, SKIPPED)
- **Token Details**: Accessible via `/customer/tokens/:id` and `/admin/tokens/:id` endpoints
- **Real-time Updates**: Socket.IO integration for queue status updates

### Missing Components
- No QR code generation for tokens
- No QR display in customer dashboard
- No QR download functionality
- No staff QR scanner interface
- No backend QR validation endpoints

## 2. New Functionality Implementation

### 2.1 Customer QR Token Generation

**Workflow:**
1. Customer selects service
2. System generates token with unique identifier
3. QR code generated with secure reference to token
4. QR displayed in customer dashboard and token details page
5. QR can be downloaded

**Key Features:**
- Unique QR reference using token ID or signed token
- Secure encoding without exposing sensitive data
- QR code display with clear visual representation
- Download option for QR code image
- Integration with existing token display components

### 2.2 Staff QR Scanner

**Requirements:**
- Accessible via staff dashboard "Scan QR" option
- Camera-based scanning with permission handling
- Manual token entry fallback
- Clear state indicators (scanning, success, failure)
- Camera lifecycle management

**Display Requirements:**
- Token number
- Customer identification (authorized view only)
- Service name
- Token status
- Queue position
- Booking/generation time

### 2.3 Backend QR Validation

**Verification Requirements:**
1. QR reference authenticity (signed/valid format)
2. Token existence in database
3. Token ownership or authorized staff access
4. Token status validation
5. Service and queue association
6. Expiry/eligibility rules enforcement
7. Duplicate scan prevention
8. Processing status tracking

**Security Measures:**
- Rate limiting on validation requests
- Database transactions for concurrency control
- Signed token validation to prevent guessing
- Proper error handling for security scenarios

## 3. Database and Migrations

### Current Schema Analysis
- `tokens` table contains `token_label` field (e.g., "AB-123")
- No dedicated QR code field needed
- Existing token ID can serve as QR reference
- Indexes already in place for token lookups

### Migration Requirements
- No schema changes needed - can leverage existing `token_id` and `token_label` fields
- May add index on token_id if not already present
- Ensure token_label is unique and non-guessable

## 4. Security Requirements

### Threat Mitigation
- **QR Guessing**: Use cryptographically secure token references
- **Replay Attacks**: Include timestamps or signed data in QR
- **Duplicate Processing**: Track scan timestamps and prevent duplicate processing
- **Unauthorized Access**: Validate staff permissions for token access
- **Cross-User Data Exposure**: Ensure proper authorization checks

### Implementation Approach
- Use existing token ID as QR reference with secure encoding
- Sign QR data with server-side secret (HMAC) for authenticity
- Validate token status and ownership during scanning
- Use database transactions for concurrent scan handling

## 5. Testing Strategy

### Backend Tests
- Valid QR reference processing
- Invalid reference handling
- Unknown token detection
- Status validation (expired, cancelled, completed)
- Duplicate scan prevention
- Concurrent scan handling
- Authorization checks for staff access

### Frontend Tests
- QR code rendering and display
- QR download functionality
- Scanner initialization and camera permission handling
- Scanner state management (success/failure/error)
- Manual reference fallback functionality

### Integration Tests
- Complete customer-to-staff workflow
- Real-time status updates via Socket.IO
- Consistent token state across all interfaces

## 6. Files and Components to Create

### Backend
- `src/routes/public.routes.js` - Add QR generation and validation endpoints
- `src/controllers/public.controller.js` - Add QR-related controller methods
- `src/services/qrcode.service.js` - QR generation service
- `src/utils/qrcode.js` - QR encoding/decoding utilities

### Frontend
- `src/pages/customer/CustomerDashboardPage.jsx` - Add QR display and download
- `src/components/domain/TokenDetailModal.jsx` - Enhance with QR display
- `src/pages/staff/StaffDashboardPage.jsx` - Add QR scanner component
- `src/components/staff/QRScanner.jsx` - New QR scanner component

### API Endpoints
- `POST /api/public/qr/generate` - Generate QR for token
- `GET /api/public/qr/validate` - Validate QR code
- `GET /api/public/qr/download` - Download QR image

## 7. Risks and Considerations

1. **QR Security**: Must ensure QR references are not guessable
2. **Performance**: QR validation should be fast and efficient
3. **Mobile Support**: Scanner must work on mobile devices
4. **Browser Compatibility**: Handle different camera capabilities
5. **Accessibility**: Ensure scanner interface is accessible to all users

## 8. Next Steps

1. Create implementation plan document (this file)
2. Develop QR code generation service
3. Add QR endpoints to public routes
4. Implement QR display in customer dashboard
4. Create staff QR scanner component
5. Implement backend QR validation
6. Test end-to-end workflow
6. Update documentation