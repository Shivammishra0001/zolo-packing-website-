// WhatsApp messages for the waste pickup flow. Pure builders: every figure in
// them comes from the stored quote / rule / slot, never from a model.
// Button and row ids carry the quote id so a tap is matched to ITS quote.

import { interactiveButtons } from "../whatsapp.mjs";
const MAX_ROW_TITLE = 24;
const MAX_ROW_DESCRIPTION = 72;

export const ids = {
  schedule: (q) => `wq:schedule:${q}`,
  more: (q) => `wq:more:${q}`,
  cancel: (q) => `wq:cancel:${q}`,
  addressOk: (q) => `wq:addrok:${q}`,
  addressEdit: (q) => `wq:addredit:${q}`,
  slot: (q, slotId) => `wq:slot:${q}:${slotId}`,
  accept: (a) => `pa:accept:${a}`,
  decline: (a) => `pa:decline:${a}`,
};

/** "wq:slot:<quote>:<slot>" -> { kind: "wq", action: "slot", id: quote, extra: slot } */
export function parseReplyId(raw) {
  const m = /^(wq|pa):([a-z]+):([a-z0-9]+)(?::([A-Za-z0-9_-]+))?$/.exec(String(raw ?? ""));
  return m ? { kind: m[1], action: m[2], id: m[3], extra: m[4] ?? null } : null;
}

const kg = (grams) => {
  const v = grams / 1000;
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
};
const rupees = (minor) => `₹${(minor / 100).toLocaleString("en-IN", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const MATERIAL_LABEL = { cardboard: "Cardboard", newspaper: "Newspaper", office_paper: "Office paper", mixed_paper: "Mixed paper" };

const buttons = (body, list) => interactiveButtons(body, list);

export const analysingText = () =>
  "Thank you! We are checking your photo now. This takes about 2-4 minutes.\nधन्यवाद! हम आपकी फ़ोटो देख रहे हैं, इसमें 2-4 मिनट लगेंगे।";

export const photoProblemText = () =>
  "Sorry, we could not open that photo. Please send it again as a normal photo (JPG or PNG, under 5 MB).\nमाफ़ कीजिए, फ़ोटो नहीं खुली। कृपया दोबारा भेजें।";

export const analysisFailedText = () =>
  "Sorry, we could not check the photo automatically. Our team will look at it and reply here.\nमाफ़ कीजिए, फ़ोटो अपने आप जाँच नहीं हो पाई। हमारी टीम जल्द जवाब देगी।";

/** Not recyclable waste paper: say what we saw, and what we do accept. */
export function rejectText(observations, acceptedMaterials) {
  const accepted = acceptedMaterials.length ? acceptedMaterials.join(", ") : "paper and cardboard";
  const what = observations.material === "other" ? "material we do not collect" : "something other than waste paper";
  return `Thank you for the photo. It looks like ${what}, so we cannot quote for it.\nWe currently collect: ${accepted}. Please send a clear photo of the waste you want to sell.\nIf you need new packaging instead, tell us the size and quantity or visit zolopacking.com/rfq.`;
}

export const noRateText = (materialLabel) =>
  `Thank you! This looks like ${materialLabel.toLowerCase()}, but we are not collecting it right now. Our team will reply here if that changes.`;

/** Evidence too weak: ask one specific question, offer more photos or cancel. */
export function needInfoMessage(quote, question) {
  return buttons(
    `We need a little more information to estimate your ${MATERIAL_LABEL[quote.analysis?.material] ?? "waste"}.\n\n${question}\n\nYou can type the answer here, or send another photo from further away.`,
    [[ids.more(quote.id), "Upload more photos"], [ids.cancel(quote.id), "Cancel request"]],
  );
}

/** The quotation. Rates and amounts come from the stored rule snapshot. */
export function quoteMessage(q) {
  const lines = [
    `♻️ Estimate ${q.quoteNumber}`,
    `Material: ${q.material}`,
    `Estimated weight: ${kg(q.estimatedMinGrams)}–${kg(q.estimatedMaxGrams)} kg`,
  ];
  const perKg = q.unit === "g" ? 1000 : 1;
  if (q.payoutPerUnitMinor != null) {
    lines.push(`Rate: ${rupees(q.payoutPerUnitMinor * perKg)} per kg`);
    lines.push(`Estimated amount: ${rupees(q.payoutMinMinor)} – ${rupees(q.payoutMaxMinor)}`);
  }
  if (q.creditsPerUnitX100 > 0) {
    lines.push(`Eco Credits: ${(q.creditsPerUnitX100 * perKg) / 100} per kg → about ${q.creditsMin}–${q.creditsMax} credits`);
  }
  lines.push("", "Final payment depends on the actual weight measured at pickup.");
  const notes = (q.limitations ?? []).filter((l) => !/^Estimated from a photo/.test(l)).slice(0, 3);
  if (notes.length) lines.push(...notes.map((n) => `• ${n}`));
  lines.push("", "अंतिम भुगतान पिकअप पर असली वज़न के हिसाब से होगा।");
  return buttons(lines.join("\n"), [[ids.schedule(q.id), "Schedule pickup"], [ids.more(q.id), "Upload more photos"], [ids.cancel(q.id), "Cancel request"]]);
}

export const quoteSummaryText = (q) =>
  `Estimate ${q.quoteNumber}: ${q.material}, ${kg(q.estimatedMinGrams)}–${kg(q.estimatedMaxGrams)} kg` +
  (q.payoutPerUnitMinor != null ? `, ${rupees(q.payoutMinMinor)}–${rupees(q.payoutMaxMinor)}` : "") +
  (q.creditsPerUnitX100 > 0 ? `, ${q.creditsMin}–${q.creditsMax} Eco Credits` : "") +
  ". Final payment depends on the weight at pickup. [Schedule pickup] [Upload more photos] [Cancel request]";

export const morePhotosText = () =>
  "Please send 1-3 more photos: one of the whole pile from a few steps back, and one close-up. Tell us the number of boxes or the weight if you know it.\nकृपया 1-3 और फ़ोटो भेजें।";

export const cancelledText = (q) => `Your request ${q.quoteNumber} is cancelled. Send a new photo any time to get a fresh estimate.`;

/** Ask for the location with WhatsApp's native share button. */
export function locationRequestMessage() {
  return {
    type: "interactive",
    interactive: {
      type: "location_request_message",
      body: { text: "Please share the pickup location using the button below. We use it only to plan this pickup.\nकृपया पिकअप की लोकेशन भेजें।" },
      action: { name: "send_location" },
    },
  };
}
export const locationRequestText = () => "Please share the pickup location (we use it only to plan this pickup). [Send location]";

export const notServiceableText = () =>
  "Sorry, we do not offer pickups at that location yet. Our team has noted your request and will contact you if we start serving your area.\nमाफ़ कीजिए, अभी इस जगह पर पिकअप उपलब्ध नहीं है।";

export const addressRequestText = () =>
  "Thank you, location received. Please type the full pickup address (house/flat, street, area) and a nearby landmark.\nकृपया पूरा पता और पास का लैंडमार्क लिखें।";

export function addressConfirmMessage(q) {
  return buttons(
    `Please confirm the pickup address:\n${q.addressText}${q.landmark ? `\nLandmark: ${q.landmark}` : ""}`,
    [[ids.addressOk(q.id), "Confirm address"], [ids.addressEdit(q.id), "Change address"]],
  );
}

export function slotListMessage(q, slots) {
  return {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: "Choose a pickup time. A collector will come during the window you pick.\nपिकअप का समय चुनें।" },
      action: {
        button: "Choose time",
        sections: [{
          title: "Available slots",
          rows: slots.map((s) => ({
            id: ids.slot(q.id, s.id),
            title: s.label.slice(0, MAX_ROW_TITLE),
            description: `${s.remaining} place${s.remaining === 1 ? "" : "s"} left`.slice(0, MAX_ROW_DESCRIPTION),
          })),
        }],
      },
    },
  };
}

export const noSlotsText = () =>
  "All pickup slots for the next few days are full. Our team will message you with a time soon.\nअगले कुछ दिनों के सभी स्लॉट भरे हैं, हमारी टीम जल्द संपर्क करेगी।";

export function scheduledText({ requestNumber, slotLabel, code }) {
  return [
    `✅ Pickup booked: ${requestNumber}`,
    `When: ${slotLabel}`,
    `Your pickup code: ${code}`,
    "Give this code to the collector only after your material has been weighed in front of you.",
    "We will message you when a collector is assigned.",
    "",
    `✅ पिकअप बुक हो गया: ${requestNumber}. कोड ${code} वज़न होने के बाद ही बताएँ।`,
  ].join("\n");
}

export const slotTakenText = () => "Sorry, that slot has just been filled. Please choose another time:";

// --- Collector ---------------------------------------------------------------------
/** Offer: area, slot and waste only. The exact address is sent after acceptance. */
export function collectorOfferMessage({ assignmentId, requestNumber, area, slotLabel, material, minGrams, maxGrams, distanceKm, expiresMinutes }) {
  return buttons(
    `New pickup offer ${requestNumber}\nArea: ${area}\nWhen: ${slotLabel}\nWaste: ${material}, about ${kg(minGrams)}–${kg(maxGrams)} kg\nDistance: about ${distanceKm} km (estimated)\nPlease reply within ${expiresMinutes} minutes.`,
    [[ids.accept(assignmentId), "Accept pickup"], [ids.decline(assignmentId), "Decline"]],
  );
}

export function collectorAddressText({ requestNumber, slotLabel, name, phone, address, landmark, latitude, longitude }) {
  return [
    `Pickup ${requestNumber} confirmed for you.`,
    `When: ${slotLabel}`,
    `Customer: ${name}${phone ? `, +${phone}` : ""}`,
    `Address: ${address}${landmark ? `\nLandmark: ${landmark}` : ""}`,
    latitude != null ? `Map: https://www.google.com/maps?q=${latitude},${longitude}` : null,
    "Weigh the material in front of the customer, then ask for their pickup code to complete it in the Zolo collector app.",
  ].filter(Boolean).join("\n");
}

export const collectorAssignedText = ({ requestNumber, collectorName, vehicle, slotLabel }) =>
  `Your pickup ${requestNumber} is confirmed. Collector: ${collectorName} (${vehicle.replace(/_/g, " ")}), ${slotLabel}.\nआपका पिकअप कन्फ़र्म है।`;
