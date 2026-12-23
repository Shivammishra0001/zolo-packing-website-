# Zolo WhatsApp templates — preview for approval

Generated 2026-12-18T08:57:54.320Z from `server/src/services/whatsapp-templates/registry`. Sample values are illustrative; real messages use the verified record named under Variables.

**37 templates**: 17 ready (a real event exists in the code) and 20 drafts (module not built — never sent). Nothing has been submitted to Meta.

| Module | Ready | Draft | Category |
|---|---|---|---|
| E-commerce | 7 | 0 | UTILITY |
| Custom packaging | 2 | 2 | UTILITY |
| Zolo Rewards | 4 | 2 | UTILITY |
| Marketplace | 4 | 0 | UTILITY |
| Branding | 0 | 4 | UTILITY |
| Digital marketing | 0 | 3 | UTILITY |
| Export | 0 | 3 | UTILITY |
| 3D packaging design | 0 | 3 | UTILITY |
| Customer support | 0 | 2 | UTILITY |
| Marketing | 0 | 1 | MARKETING |

## E-commerce

### `zolo_order_received` — ready

- Category: **UTILITY**
- Trigger: `ORDER_CREATED` — services/orders.mjs placeOrder
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `order_number` ← Order.orderNumber (e.g. "ORD-10245"); `order_total` ← Order.grandTotalMinor, formatted as rupees (e.g. "₹12,500.00"); `order_id` ← Order.id (link only) (e.g. "clx8k2a0z0001")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Order received*
> 
> Hi Rahul, thank you for your order with Zolo Packaging.
> 
> Order number: *ORD-10245*
> Order value: ₹12,500.00
> 
> Our team will review it and confirm shortly. You can view your order anytime from your account.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View order → https://zolopacking.com/account/orders/clx8k2a0z0001]

**Hindi** (`hi`)

> *ऑर्डर प्राप्त हुआ*
> 
> नमस्ते Rahul, Zolo Packaging से ऑर्डर करने के लिए धन्यवाद।
> 
> ऑर्डर नंबर: *ORD-10245*
> ऑर्डर राशि: ₹12,500.00
> 
> हमारी टीम इसकी जाँच करके जल्द ही पुष्टि करेगी। आप अपने अकाउंट में कभी भी अपना ऑर्डर देख सकते हैं।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [ऑर्डर देखें → https://zolopacking.com/account/orders/clx8k2a0z0001]

### `zolo_order_confirmed` — ready

- Category: **UTILITY**
- Trigger: `ORDER_CONFIRMED` — services/orders.mjs adminUpdateStatus (CONFIRMED)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `order_number` ← Order.orderNumber (e.g. "ORD-10245"); `order_id` ← Order.id (link only) (e.g. "clx8k2a0z0001")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Order confirmed*
> 
> Hi Rahul, your order *ORD-10245* has been confirmed by our team and is now being prepared.
> 
> We will message you again when it is dispatched.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View order → https://zolopacking.com/account/orders/clx8k2a0z0001]

**Hindi** (`hi`)

> *ऑर्डर की पुष्टि हो गई*
> 
> नमस्ते Rahul, हमारी टीम ने आपके ऑर्डर *ORD-10245* की पुष्टि कर दी है और इसकी तैयारी शुरू हो गई है।
> 
> ऑर्डर भेजे जाने पर हम आपको फिर से message करेंगे।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [ऑर्डर देखें → https://zolopacking.com/account/orders/clx8k2a0z0001]

### `zolo_payment_received` — ready

- Category: **UTILITY**
- Trigger: `PAYMENT_RECEIVED` — orders.mjs adminUpdatePayment (PAID) · payment-requests.mjs approve
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `amount` ← Payment.amountMinor (status PAID/SUCCESS), formatted as rupees (e.g. "₹5,000.00"); `order_number` ← Order.orderNumber (e.g. "ORD-10245")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Payment received*
> 
> Hi Rahul, we have received your payment of *₹5,000.00* for order *ORD-10245*.
> 
> Thank you for choosing Zolo Packaging. You can see all your payments in your account.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View payments → https://zolopacking.com/account/payments]

**Hindi** (`hi`)

> *भुगतान प्राप्त हुआ*
> 
> नमस्ते Rahul, ऑर्डर *ORD-10245* के लिए आपका *₹5,000.00* का भुगतान हमें मिल गया है।
> 
> Zolo Packaging चुनने के लिए धन्यवाद। आप अपने सभी भुगतान अपने अकाउंट में देख सकते हैं।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [भुगतान देखें → https://zolopacking.com/account/payments]

### `zolo_order_dispatched` — ready

- Category: **UTILITY**
- Trigger: `SHIPMENT_DISPATCHED` — orders.mjs adminUpdateStatus (SHIPPED) · adminAddShipmentEvent (AWB_BOOKED)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `order_number` ← Order.orderNumber (e.g. "ORD-10245")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Order dispatched*
> 
> Hi Rahul, good news! Your order *ORD-10245* has been dispatched and is on its way.
> 
> Tap below to see the courier and tracking details.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Track order → https://zolopacking.com/account/tracking]

**Hindi** (`hi`)

> *ऑर्डर भेज दिया गया*
> 
> नमस्ते Rahul, आपका ऑर्डर *ORD-10245* भेज दिया गया है और आप तक पहुँचने के रास्ते में है।
> 
> कूरियर और ट्रैकिंग की जानकारी देखने के लिए नीचे टैप करें।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [ऑर्डर ट्रैक करें → https://zolopacking.com/account/tracking]

### `zolo_order_delivered` — ready

- Category: **UTILITY**
- Trigger: `ORDER_DELIVERED` — orders.mjs adminUpdateStatus (DELIVERED) · adminAddShipmentEvent (DELIVERED)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `order_number` ← Order.orderNumber (e.g. "ORD-10245"); `order_id` ← Order.id (link only) (e.g. "clx8k2a0z0001")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Order delivered*
> 
> Hi Rahul, your order *ORD-10245* has been delivered.
> 
> We hope the packaging works well for your business. If anything is not right, reply to this message and our team will help.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team] [View order → https://zolopacking.com/account/orders/clx8k2a0z0001]

**Hindi** (`hi`)

> *ऑर्डर डिलीवर हो गया*
> 
> नमस्ते Rahul, आपका ऑर्डर *ORD-10245* डिलीवर हो गया है।
> 
> हमें उम्मीद है कि पैकेजिंग आपके बिज़नेस के लिए सही रहेगी। कोई भी समस्या हो तो इस message का जवाब दें, हमारी टीम मदद करेगी।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [टीम से बात करें] [ऑर्डर देखें → https://zolopacking.com/account/orders/clx8k2a0z0001]

### `zolo_order_cancelled` — ready

- Category: **UTILITY**
- Trigger: `ORDER_CANCELLED` — orders.mjs adminUpdateStatus (CANCELLED) · cancelMyOrder (no notification today)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `order_number` ← Order.orderNumber (e.g. "ORD-10245")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Order cancelled*
> 
> Hi Rahul, your order *ORD-10245* has been cancelled.
> 
> If you have any questions about this cancellation, reply to this message and our team will help you.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

**Hindi** (`hi`)

> *ऑर्डर रद्द कर दिया गया*
> 
> नमस्ते Rahul, आपका ऑर्डर *ORD-10245* रद्द कर दिया गया है।
> 
> इस बारे में कोई सवाल हो तो इस message का जवाब दें, हमारी टीम आपकी मदद करेगी।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [टीम से बात करें]

### `zolo_refund_processed` — ready

- Category: **UTILITY**
- Trigger: `REFUND_UPDATE` — orders.mjs adminCreateRefund · crm.mjs refundPayment · returns.mjs adminCompleteRefund (Refund.status processed only)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `refund_amount` ← Refund.amountMinor (status processed), formatted as rupees (e.g. "₹2,000.00"); `order_number` ← Order.orderNumber (e.g. "ORD-10245")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Refund processed*
> 
> Hi Rahul, we have processed a refund of *₹2,000.00* for order *ORD-10245*.
> 
> The time it takes to reach your account depends on your bank or payment method.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View payments → https://zolopacking.com/account/payments]

**Hindi** (`hi`)

> *रिफंड प्रोसेस हो गया*
> 
> नमस्ते Rahul, ऑर्डर *ORD-10245* के लिए *₹2,000.00* का रिफंड हमने प्रोसेस कर दिया है।
> 
> आपके अकाउंट में पहुँचने का समय आपके बैंक या भुगतान के तरीके पर निर्भर करता है।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [भुगतान देखें → https://zolopacking.com/account/payments]

## Custom packaging

### `zolo_enquiry_received` — ready

- Category: **UTILITY**
- Trigger: `RFQ_SUBMITTED` — services/rfq.mjs createRfq / submitMyRfq (no WhatsApp to the customer today)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `rfq_number` ← Rfq.rfqNumber (e.g. "RFQ-1042")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Enquiry received*
> 
> Hi Rahul, thank you for your custom packaging enquiry.
> 
> Reference: *RFQ-1042*
> 
> Our packaging team is reviewing your requirements and will share a quotation with you. You can follow it from your account.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View quotations → https://zolopacking.com/account/quotations]

**Hindi** (`hi`)

> *आपकी enquiry मिल गई*
> 
> नमस्ते Rahul, कस्टम पैकेजिंग enquiry भेजने के लिए धन्यवाद।
> 
> रेफरेंस: *RFQ-1042*
> 
> हमारी पैकेजिंग टीम आपकी ज़रूरतें देख रही है और आपको quotation भेजेगी। आप इसे अपने अकाउंट में देख सकते हैं।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Quotation देखें → https://zolopacking.com/account/quotations]

### `zolo_quotation_ready` — ready

- Category: **UTILITY**
- Trigger: `QUOTATION_CREATED` — rfq.mjs adminCreateQuotation · marketplace.mjs sellerSubmitQuote (also QUOTATION_UPDATED)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `quotation_number` ← Quotation.quotationNumber (e.g. "QT-1018"); `rfq_number` ← Rfq.rfqNumber (e.g. "RFQ-1042"); `quotation_total` ← Quotation.grandTotalMinor, formatted as rupees (e.g. "₹48,000.00")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Your quotation is ready*
> 
> Hi Rahul, your quotation *QT-1018* for enquiry RFQ-1042 is ready.
> 
> Quoted amount: *₹48,000.00*
> 
> Please review it in your account. You can accept it there or ask our team for changes.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team] [View quotation → https://zolopacking.com/account/quotations]

**Hindi** (`hi`)

> *आपका quotation तैयार है*
> 
> नमस्ते Rahul, enquiry RFQ-1042 के लिए आपका quotation *QT-1018* तैयार है।
> 
> कोट की गई राशि: *₹48,000.00*
> 
> कृपया इसे अपने अकाउंट में देखें। आप वहीं इसे accept कर सकते हैं या हमारी टीम से बदलाव के लिए कह सकते हैं।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [टीम से बात करें] [Quotation देखें → https://zolopacking.com/account/quotations]

### `zolo_sample_ready` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No sample-request workflow exists (SalesOrderSample only stores files)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `rfq_number` ← Rfq.rfqNumber (e.g. "RFQ-1042")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Sample ready*
> 
> Hi Rahul, the packaging sample for your enquiry *RFQ-1042* is ready.
> 
> Our team will contact you to arrange how you would like to receive it.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_production_update` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No production-tracking module exists (admin Production page is a placeholder)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `order_number` ← Order.orderNumber (e.g. "ORD-10245"); `production_stage` ← future production stage field (e.g. "printing")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Production update*
> 
> Hi Rahul, here is an update on your order *ORD-10245*.
> 
> Current production stage: *printing*
> 
> We will keep you informed as it moves forward.
> 
> _Zolo Packaging · One stop for all business_

## Zolo Rewards

### `zolo_recycling_request_received` — ready

- Category: **UTILITY**
- Trigger: `RECYCLING_CREATED` — services/recycling.mjs createRequest (in-app only today)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← RecyclingRequest.requestNumber (e.g. "RCY-2026-000123"); `material` ← RecyclingRequest.material (e.g. "corrugated cardboard")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Recycling request received*
> 
> Hi Rahul, thank you for choosing to recycle with Zolo Rewards.
> 
> Request: *RCY-2026-000123*
> Material: corrugated cardboard
> 
> Our team will review it and contact you about the pickup.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View request → https://zolopacking.com/account/recycle]

**Hindi** (`hi`)

> *रीसाइक्लिंग अनुरोध मिल गया*
> 
> नमस्ते Rahul, Zolo Rewards के साथ रीसाइक्लिंग करने के लिए धन्यवाद।
> 
> अनुरोध: *RCY-2026-000123*
> सामग्री: corrugated cardboard
> 
> हमारी टीम इसकी जाँच करके पिकअप के बारे में आपसे संपर्क करेगी।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [अनुरोध देखें → https://zolopacking.com/account/recycle]

### `zolo_pickup_confirmed` — ready

- Category: **UTILITY**
- Trigger: `RECYCLING_PICKUP_SCHEDULED` — services/recycling.mjs adminSchedulePickup
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← RecyclingRequest.requestNumber (e.g. "RCY-2026-000123"); `pickup_date` ← RecyclingRequest.pickupScheduledFor (IST date); not sent when empty (e.g. "20 Dec 2026")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Pickup confirmed*
> 
> Hi Rahul, the pickup for your recycling request *RCY-2026-000123* is scheduled for *20 Dec 2026*.
> 
> Please keep the material packed and ready. Our team will contact you if anything changes.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team] [View request → https://zolopacking.com/account/recycle]

**Hindi** (`hi`)

> *पिकअप तय हो गया*
> 
> नमस्ते Rahul, आपके रीसाइक्लिंग अनुरोध *RCY-2026-000123* का पिकअप *20 Dec 2026* को तय किया गया है।
> 
> कृपया सामग्री पैक करके तैयार रखें। कोई बदलाव होने पर हमारी टीम आपसे संपर्क करेगी।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [टीम से बात करें] [अनुरोध देखें → https://zolopacking.com/account/recycle]

### `zolo_waste_collected` — ready

- Category: **UTILITY**
- Trigger: `RECYCLING_RECEIVED` — services/recycling.mjs adminMarkReceived
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← RecyclingRequest.requestNumber (e.g. "RCY-2026-000123")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Material received*
> 
> Hi Rahul, we have received the material for your recycling request *RCY-2026-000123*.
> 
> Our team will now verify it. Your reward credits are confirmed only after this check.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View request → https://zolopacking.com/account/recycle]

**Hindi** (`hi`)

> *सामग्री प्राप्त हुई*
> 
> नमस्ते Rahul, आपके रीसाइक्लिंग अनुरोध *RCY-2026-000123* की सामग्री हमें मिल गई है।
> 
> अब हमारी टीम इसकी जाँच करेगी। जाँच पूरी होने के बाद ही आपके reward credits तय होंगे।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [अनुरोध देखें → https://zolopacking.com/account/recycle]

### `zolo_rewards_credited` — ready

- Category: **UTILITY**
- Trigger: `RECYCLING_APPROVED` — services/recycling.mjs adminApprove (posts the RECYCLING_REWARD transaction)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `credits` ← EcoCreditTransaction.amount (RECYCLING_REWARD) (e.g. "250"); `request_number` ← RecyclingRequest.requestNumber (e.g. "RCY-2026-000123"); `balance` ← EcoCreditTransaction.balanceAfter (e.g. "1,250")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Rewards credited*
> 
> Hi Rahul, *250 Zolo Rewards credits* have been added to your account for recycling request RCY-2026-000123.
> 
> Your credit balance is now *1,250*. Thank you for recycling with us.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View rewards → https://zolopacking.com/account/recycle]

**Hindi** (`hi`)

> *Rewards credits जोड़ दिए गए*
> 
> नमस्ते Rahul, रीसाइक्लिंग अनुरोध RCY-2026-000123 के लिए आपके अकाउंट में *250 Zolo Rewards credits* जोड़ दिए गए हैं।
> 
> अब आपका credit balance *1,250* है। हमारे साथ रीसाइक्लिंग करने के लिए धन्यवाद।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Rewards देखें → https://zolopacking.com/account/recycle]

### `zolo_waste_estimate` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No estimate step exists; credits are only calculated at verification
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← RecyclingRequest.requestNumber (e.g. "RCY-2026-000123"); `estimated_credits` ← future estimate field (e.g. "200")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Estimated rewards*
> 
> Hi Rahul, based on the details of recycling request *RCY-2026-000123*, the estimated reward is about *200 credits*.
> 
> This is an estimate. The final credits are confirmed only after our team verifies the material.
> 
> _Zolo Packaging · One stop for all business_

### `zolo_collector_assigned` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No collector / pickup-agent entity exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← RecyclingRequest.requestNumber (e.g. "RCY-2026-000123"); `collector_name` ← future collector record (e.g. "Suresh")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Pickup partner assigned*
> 
> Hi Rahul, *Suresh* from our team will collect the material for recycling request RCY-2026-000123.
> 
> Please keep the material packed and ready for pickup.
> 
> _Zolo Packaging · One stop for all business_

## Marketplace

### `zolo_seller_registration_received` — ready

- Category: **UTILITY**
- Trigger: `SELLER_SUBMITTED` — services/onboarding.mjs submit
- Variables: `contact_name` ← User.firstName (seller account user) (e.g. "Anita"); `seller_name` ← SupplierProfile.displayName ?? legalName (e.g. "Sharma Packaging Works")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Seller application received*
> 
> Hi Anita, thank you for applying to sell on Zolo Packaging as *Sharma Packaging Works*.
> 
> Our team is reviewing your details and documents. We will update you once the review is complete.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [View application → https://zolopacking.com/seller/onboarding]

**Hindi** (`hi`)

> *Seller आवेदन मिल गया*
> 
> नमस्ते Anita, *Sharma Packaging Works* के रूप में Zolo Packaging पर बेचने के लिए आवेदन करने का धन्यवाद।
> 
> हमारी टीम आपकी जानकारी और दस्तावेज़ों की जाँच कर रही है। जाँच पूरी होने पर हम आपको बताएँगे।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [आवेदन देखें → https://zolopacking.com/seller/onboarding]

### `zolo_seller_approved` — ready

- Category: **UTILITY**
- Trigger: `SELLER_APPROVED` — services/admin.mjs approve
- Variables: `contact_name` ← User.firstName (seller account user) (e.g. "Anita"); `seller_name` ← SupplierProfile.displayName ?? legalName (e.g. "Sharma Packaging Works")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Seller account approved*
> 
> Hi Anita, *Sharma Packaging Works* has been approved as a seller on Zolo Packaging.
> 
> You can now sign in to the seller portal to add products and respond to enquiries.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Open seller portal → https://zolopacking.com/seller/dashboard]

**Hindi** (`hi`)

> *Seller अकाउंट स्वीकृत*
> 
> नमस्ते Anita, *Sharma Packaging Works* को Zolo Packaging पर seller के रूप में स्वीकृति मिल गई है।
> 
> अब आप seller portal में sign in करके products जोड़ सकते हैं और enquiries का जवाब दे सकते हैं।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Seller portal खोलें → https://zolopacking.com/seller/dashboard]

### `zolo_listing_approved` — ready

- Category: **UTILITY**
- Trigger: `LISTING_APPROVED` — services/seller-products.mjs approveListing (no notification today)
- Variables: `contact_name` ← User.firstName (seller account user) (e.g. "Anita"); `product_name` ← Product.name (e.g. "5-ply corrugated box 12x10x8")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Product listing approved*
> 
> Hi Anita, your product *5-ply corrugated box 12x10x8* has been approved and is now live on Zolo Packaging.
> 
> You can manage it anytime from the seller portal.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Open seller portal → https://zolopacking.com/seller/dashboard]

**Hindi** (`hi`)

> *Product listing स्वीकृत*
> 
> नमस्ते Anita, आपका product *5-ply corrugated box 12x10x8* स्वीकृत हो गया है और अब Zolo Packaging पर live है।
> 
> आप इसे कभी भी seller portal से manage कर सकते हैं।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Seller portal खोलें → https://zolopacking.com/seller/dashboard]

### `zolo_payout_processed` — ready

- Category: **UTILITY**
- Trigger: `PAYOUT_PAID` — services/payouts.mjs markPaid
- Variables: `contact_name` ← User.firstName (seller account user) (e.g. "Anita"); `payout_amount` ← Payout.netPayableMinor, formatted as rupees (e.g. "₹36,400.00"); `payout_number` ← Payout.payoutNumber (e.g. "PO-1007")
- At Meta: en: not submitted, hi: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Payout processed*
> 
> Hi Anita, your payout of *₹36,400.00* (reference PO-1007) has been processed.
> 
> If you have any questions about this settlement, reply to this message and our team will help.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

**Hindi** (`hi`)

> *Payout प्रोसेस हो गया*
> 
> नमस्ते Anita, आपका *₹36,400.00* का payout (रेफरेंस PO-1007) प्रोसेस हो गया है।
> 
> इस settlement के बारे में कोई सवाल हो तो इस message का जवाब दें, हमारी टीम मदद करेगी।
> 
> _Zolo Packaging · One stop for all business_

Buttons: [टीम से बात करें]

## Branding

### `zolo_branding_request_received` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No branding/artwork backend (admin Artwork page is a placeholder)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future branding request reference (e.g. "BRD-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Branding request received*
> 
> Hi Rahul, thank you for your branding request *BRD-1001*.
> 
> Our design team will review your requirements and get back to you with the next steps.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_branding_quotation_ready` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No branding/artwork backend (admin Artwork page is a placeholder)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future branding request reference (e.g. "BRD-1001"); `quotation_total` ← future branding quotation total (e.g. "₹15,000.00")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Branding quotation ready*
> 
> Hi Rahul, the quotation for your branding request *BRD-1001* is ready.
> 
> Quoted amount: *₹15,000.00*
> 
> Reply to this message if you would like to discuss it with our team.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_artwork_approval` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No branding/artwork backend (admin Artwork page is a placeholder)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future branding request reference (e.g. "BRD-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Artwork ready for approval*
> 
> Hi Rahul, the artwork for your branding request *BRD-1001* is ready for your review.
> 
> Please check it and let us know if you approve it or need changes.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_branding_completed` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No branding/artwork backend (admin Artwork page is a placeholder)
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future branding request reference (e.g. "BRD-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Branding completed*
> 
> Hi Rahul, the branding work for request *BRD-1001* is complete.
> 
> Thank you for working with Zolo Packaging. Reply here if you need anything else.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

## Digital marketing

### `zolo_campaign_request_received` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — Digital marketing (AdSens) exists only as database tables; no service or route uses them
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future campaign request reference (e.g. "MKT-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Campaign request received*
> 
> Hi Rahul, thank you for your digital marketing request *MKT-1001*.
> 
> Our marketing team will review it and contact you to plan the campaign.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_campaign_status` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — Digital marketing (AdSens) exists only as database tables; no service or route uses them
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future campaign reference (e.g. "MKT-1001"); `campaign_status` ← future campaign status (e.g. "live")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Campaign update*
> 
> Hi Rahul, here is an update on your campaign *MKT-1001*.
> 
> Current status: *live*
> 
> Reply to this message if you have any questions.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_campaign_report_ready` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — Digital marketing (AdSens) exists only as database tables; no service or route uses them
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future campaign reference (e.g. "MKT-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Campaign report ready*
> 
> Hi Rahul, the performance report for your campaign *MKT-1001* is ready.
> 
> Our team will share it with you and walk you through the results.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

## Export

### `zolo_export_enquiry_received` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No export module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `enquiry_number` ← future export enquiry reference (e.g. "EXP-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Export enquiry received*
> 
> Hi Rahul, thank you for your export enquiry *EXP-1001*.
> 
> Our export team will review your requirements and contact you with the next steps.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_export_documents_required` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No export module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `enquiry_number` ← future export enquiry reference (e.g. "EXP-1001"); `documents` ← future export checklist (e.g. "IEC certificate, GST certificate")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Documents required*
> 
> Hi Rahul, to continue with export enquiry *EXP-1001*, we need the following documents: IEC certificate, GST certificate.
> 
> Please share them by replying to this message.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_export_shipment_update` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No export module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `enquiry_number` ← future export shipment reference (e.g. "EXP-1001"); `shipment_status` ← future export shipment status (e.g. "cleared customs")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Export shipment update*
> 
> Hi Rahul, here is an update on export shipment *EXP-1001*.
> 
> Current status: *cleared customs*
> 
> We will keep you informed as it progresses.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

## 3D packaging design

### `zolo_design_request_received` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No 3D packaging design module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future design request reference (e.g. "DSN-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Design request received*
> 
> Hi Rahul, thank you for your 3D packaging design request *DSN-1001*.
> 
> Our design team will review it and contact you about the details.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_design_preview_ready` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No 3D packaging design module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future design request reference (e.g. "DSN-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Design preview ready*
> 
> Hi Rahul, the 3D preview for your design request *DSN-1001* is ready.
> 
> Our team will share it with you for review.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_design_approval_required` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No 3D packaging design module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `request_number` ← future design request reference (e.g. "DSN-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Design approval needed*
> 
> Hi Rahul, your packaging design *DSN-1001* is waiting for your approval.
> 
> Please review it and let us know if you approve it or need changes.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

## Customer support

### `zolo_support_ticket_created` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No support-ticket module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `ticket_number` ← future support ticket reference (e.g. "SUP-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Support request received*
> 
> Hi Rahul, we have received your support request *SUP-1001*.
> 
> Our team will look into it and get back to you.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

### `zolo_support_ticket_resolved` — draft (module not built)

- Category: **UTILITY**
- Trigger: none yet — No support-ticket module exists
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `ticket_number` ← future support ticket reference (e.g. "SUP-1001")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *Support request resolved*
> 
> Hi Rahul, your support request *SUP-1001* has been marked as resolved.
> 
> If the issue is not fully solved, reply to this message and we will reopen it.
> 
> _Zolo Packaging · One stop for all business_

Buttons: [Talk to our team]

## Marketing

### `zolo_packaging_offer` — draft (module not built)

- Category: **MARKETING** · requires marketing opt-in
- Trigger: none yet — PROMOTION event exists but is never fired, and consent has no timestamp/source yet
- Variables: `customer_name` ← User.firstName (e.g. "Rahul"); `coupon_code` ← Coupon.code (active, assigned or public) (e.g. "PACK10"); `valid_until` ← Coupon end date (IST) (e.g. "31 Dec 2026")
- At Meta: en: not submitted
- Validation: ✅ passes

**English** (`en`)

> *An offer on your next order*
> 
> Hi Rahul, here is an offer for your next packaging order with Zolo Packaging.
> 
> Use code *PACK10* at checkout before 31 Dec 2026 to use this offer.
> 
> _Reply STOP to unsubscribe_

Buttons: [Shop now → https://zolopacking.com/]
