// Local suggestions only. Never include sender-controlled text in the result.
function triageMail(message, now = new Date()) {
  const mail = message || {};
  const text = [mail.subject,mail.bodyPreview].filter(value=>typeof value==='string')
    .join(' ').toLowerCase().replace(/[‐‑–—-]/g,' ').replace(/\s+/g,' ').trim()
    .replace(/\bp\.\s*o\.|\bpurchase order\b/g,'po').replace(/\bpo\s*#(?= |$)/g,'po');
  const result = (priority,category,reason,advice) => ({priority,category,reason,advice});

  // A change of payment destination or a vehicle incident warrants independent review.
  const bank = /\b(bank(?:ing)? (?:details|account|information)|account number|payment (?:instructions|details)|beneficiary|remittance details)\b/;
  if ((bank.test(text) && /\b(new|chang(?:e|ed|ing)|updated?|replace|different|amended|switch)\b/.test(text)) ||
      /\b(?:payment fraud|invoice scam|redirect (?:the )?payment|pay (?:to|into) (?:a |our |this )?new account)\b/.test(text)) {
    return result('Now','Payment check','Possible payment change or fraud.',
      'Pause payment. Verify the request with finance using a known contact, independent of this email.');
  }
  const signals = text
    .replace(/\b(?:not|no|non|no longer|nothing)(?: (?:an?|very|particularly))? ?(?:urgent(?:ly)?|urgency|rush|emergency|overdue|critical|immediately|immediate action|safety (?:issue|risk|concern))\b/g,'')
    .replace(/\b(?:not past due|not due today|no action required today)\b/g,'');
  const incident = /\b(?:safety (?:risk|issue|hazard|incident|concern)|unsafe|brake failure|fuel leak|collision|accident|broken? down|stranded|roadside assistance|out of service)\b/;
  const breakdown = /\b(?:bus|vehicle|fleet|roadside) (?:\d+ )?breakdown\b|^breakdown(?:[: #]+(?:bus|vehicle|fleet|\d)|$)/;
  if (incident.test(signals) || breakdown.test(signals)) {
    return result('Now','Workshop safety','Possible safety issue or vehicle disruption.',
      'Check the incident and vehicle details with workshop control. Follow the site escalation procedure.');
  }

  const request = /\bpo (?:number )?(?:request(?:ed)?|needed|required|please)\b/.test(text) ||
    /\b(?:request(?:ing)?|raise|issue|supply|provide|need|send|missing)(?: [a-z]+){0,4} po\b/.test(text);
  const invoice = /\b(?:invoices?|inv\s*#?\d+|credit notes?|exflow|statement of account|remittance)\b/.test(text);
  const info = /\b(?:fyi|for (?:your )?information|newsletter|automatic reply|out of office|no (?:action|reply) (?:required|needed)|unsubscribe)\b/.test(text);
  let category = 'General';
  let advice = mail.hasAttachments
    ? 'Confirm the sender and context before opening attachments.'
    : 'Read the full thread and check whether anyone needs a reply.';
  if (request) {
    category = 'PO request';
    advice = 'Check PO Request and Sent Items for duplicates. Verify supplier, asset and line details before seeking approval.';
  } else if (/\b(?:quotes?|quotation|estimate for)\b/.test(text) && !invoice) {
    category = 'Quote';
    advice = 'Check the fleet or job, price, lead time and expiry. Confirm approval before ordering.';
  } else if (/\bwork orders?\b/.test(text) && /\b(?:review|open|close|receipt)\b/.test(text)) {
    category = 'Work order';
    advice = 'Compare the open POs with delivery evidence. Check outstanding receipts before arranging closure.';
  } else if (invoice) {
    category = 'Invoice';
    advice = 'Compare the original invoice with ExFlow. Check subtotal before GST, invoice number, PO and receipts on every line.';
  } else if (/\b(?:parts?|spares?|stock|deliver(?:y|ies|ed)|dispatch(?:ed)?|packing slips?|back ?orders?|freight|courier)\b/.test(text)) {
    category = 'Parts & delivery';
    advice = 'Match the delivery to the open PO. Check quantities received and prior receipts before requesting confirmation.';
  } else if (/\b(?:po|workshop|work order|maintenance|service booking|fleet|bus|buses|repair|vehicle|inspection)\b/.test(text)) {
    category = 'Workshop';
    advice = 'Check the fleet number, job reference and timing with the workshop.';
  } else if (/\b(?:mentioned you|in teams|teams message)\b/.test(text)) {
    category = 'Teams';
    advice = 'Open Teams directly and check the conversation for a request or deadline.';
  } else if (/\b(?:promo code|limited time offer|special offer|first order discount|cashback)\b/.test(text)) {
    category = 'Promotion';
    advice = 'Skip this unless it relates to an existing workshop order.';
  } else if (info) {
    category = 'Information';
    advice = 'Scan the update for changes that affect the workshop.';
  }
  const suggest = (priority,reason) => result(priority,category,reason,advice);

  // Graph flags may carry UTC timestamps or Auckland wall times without an offset.
  // Compare calendar days, never the browser's local time or an assumed NZ offset.
  function day(value,zone = 'UTC') {
    if (!value) return null;
    if (typeof value === 'string' && !/(?:Z|[+-]\d\d:\d\d)$/i.test(value)) {
      if (/^\d{4}-\d\d-\d\d$/.test(value)) return value;
      if (!/^\d{4}-\d\d-\d\dT/.test(value)) return null;
      if (zone==='Pacific/Auckland' || zone==='New Zealand Standard Time') return value.slice(0,10);
      if (zone!=='UTC') return null;
      value += 'Z';
    }
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    return new Intl.DateTimeFormat('sv-SE',{timeZone:'Pacific/Auckland'}).format(date);
  }
  const flag = mail.flag || {};
  const flagged = flag.flagStatus==='flagged';
  const due = flagged && day(flag.dueDateTime?.dateTime,flag.dueDateTime?.timeZone);
  const today = due || /\btoday\b/.test(signals) ? day(now) : null;
  if (due && today && due<today) return suggest('Now','Outlook flag is overdue in Auckland.');
  if (flag.flagStatus==='complete') return suggest('FYI','Follow-up is marked complete in Outlook.');
  if (/\b(?:urgent(?:ly)?|asap|immediately|emergency|critical|immediate action)\b/.test(signals))
    return suggest('Now','The message uses urgent language. Verify the request.');
  if (due && due===today) return suggest('Today','Outlook flag is due today in Auckland.');
  if (mail.importance==='high') return suggest('Today','Marked high importance in Outlook.');
  if (flagged) return due ? suggest('Review','Flagged for a later date.') : suggest('Today','Flagged for follow-up in Outlook.');
  if (/\b(?:overdue|past due|final reminder)\b/.test(signals)) return suggest('Today','The message mentions an overdue item.');
  if (today && /\b(?:due|needed|by|before|reply|respond) (?:end of )?today\b/.test(signals) && day(mail.receivedDateTime)===today)
    return suggest('Today','A message received today mentions a same-day deadline.');
  if (info || category==='Promotion') return suggest('FYI','The message appears informational.');
  if (category==='Work order') return suggest('Today','Work orders may need review before closure.');
  if (category==='Quote') return suggest('Review','Possible supplier quote.');
  if (category==='Teams') return suggest('Review','This appears to be a chat notification.');
  if (request) return suggest('Today','Possible purchase order request.');
  if (invoice) return suggest('Review','Possible invoice or accounts document.');
  if (category==='Parts & delivery') return suggest('Review','The message mentions parts or delivery.');
  if (category==='Workshop') return suggest('Review','The message mentions workshop activity.');
  return suggest('Review',mail.isRead===false ? 'Unread message with no clear deadline.' : 'No clear priority signal in the preview.');
}
