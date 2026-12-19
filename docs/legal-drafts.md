# Unpublished legal drafting checklist — not a final policy

Complete the legal business identity, jurisdiction, contact email, applicable consumer/privacy obligations and retention schedules before publishing. Have qualified legal counsel review.

## Privacy notice draft topics
- Identify the service operator and explain the scope of account holder and guest data.
- Account registration uses email and Supabase Authentication. Restaurant owners provide menu content, images, location, hours, branding, translations and dietary labels. Published menus and public image URLs can be accessible to anyone with the URL. Do not upload confidential material.
- Menu open events record a menu slug, timestamp, QR/direct source and optional table label; these do not represent unique visitors. Infrastructure providers may process request metadata. Authentication sessions are stored in the browser.
- Manual billing stores plan request, payment reference, amount, and recorded payment date. MenuTap currently does not collect card details. Administrator audit events store action, actor identifier, affected restaurant and time.
- Document actual processors (hosting and Supabase), actual locations/transfers, lawful purposes and basis, retention, deletion, rights and contact routes. Confirm applicable obligations before publication. Add payment and email providers only when connected.

## Terms draft topics
- Identify the operator, service, eligible accounts, account safety and restaurant responsibilities.
- Owners are responsible for menu descriptions, prices, food information, dietary/allergen claims and rights to uploaded content; the service does not independently verify those statements.
- Starter and paid plans have described limits; manual upgrade requests are not automatic payments. Specify actual billing, renewal, cancellation, refund and tax terms after the commercial model is chosen.
- Describe acceptable use, suspension conditions, content rights, data export, service availability, deletion and termination, complaint resolution and governing law. Avoid unsupported uptime or legal guarantees.

### V5.4 engagement additions to privacy review
- Restaurant owners can opt in to publishing their business WhatsApp number, contact telephone, email and website. These are included in the published menu.
- The cart is held locally during the menu session. WhatsApp handoff is initiated by the guest; the generated order message includes selected dishes, quantities, estimated prices, optional notes and table label. MenuTap does not receive the order or process payment. WhatsApp and the restaurant handle the message and confirmation.
- Optional guest feedback includes rating, comment, table label, submission ID and timestamp. It is visible only to the restaurant owner and authorized platform administrators, not other guests. Owners can remove feedback. Guests are asked not to include personal or payment information.
- Document actual retention, deletion requests, feedback processing purposes and third-party disclosures before launching a final policy.
