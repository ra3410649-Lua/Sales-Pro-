# SalesPro Security Specification

## Data Invariants
1. **Role Isolation (RBAC)**: Only verified Admins (`admins/{uid}` or bootstrapped owner email) can approve/pay commissions, edit global commission tiers, or manage user roles. Managers can manage team goals and sales records. Sellers can only read/create their own sales, goals, opportunities, and commissions.
2. **PII Protection**: Seller CPF, email, phone, and WhatsApp are strictly protected under `/sellers/{sellerId}` with `get`/`list` restricted to Admin, Manager, or the matching seller UID/email.
3. **No Automatic Commission Payouts**: Commissions are created as `pending` (or `cancelled` if order is cancelled/returned/unpaid) and require explicit Admin approval (`approved`) before `paid` with a payment reference.
4. **Temporal & Immutable Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time`.
