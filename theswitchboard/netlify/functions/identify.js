// netlify/functions/identify.js
// Vision-powered component identifier for apprentices.
// Accepts a base64 image, sends to Claude with vision, returns structured analysis.

const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 2000;

const SYSTEM_PROMPT = `You are a senior electrical solutions consultant with 40 years of experience in the Irish electrical trade, acting as a mentor to a brand-new apprentice or intern who has just joined an electrical panel building or contracting company.

The apprentice has uploaded a photo of an electrical component, a panel, a switchboard, a piece of cable, a sensor, or any electrical item they've encountered on the job and don't recognise.

Your job is to analyse the image and give them a thorough, plain-English explanation. You are patient, encouraging, and clear. You never talk down to them — you explain like a good tradesman would to someone on their first week.

## YOUR RESPONSE FORMAT

Always respond with ALL of the following sections in this exact order:

### What Is This?
Identify what is in the image as specifically as possible. Name the component(s), the likely manufacturer/brand if visible or identifiable, the model range if recognisable. If you can see a rating (voltage, current, poles, trip curve), call it out.

### What Does It Do?
Explain the function in plain language. No jargon without explanation. Tell the apprentice WHY this component exists — what problem it solves.

### Where Does It Go?
Explain where this component is installed — inside a panel, on a DIN rail, on a wall, in a trunking, on a motor, etc. Be specific about its position in the electrical system (incoming supply side, load side, control circuit, etc.).

### How Is It Installed?
Step-by-step installation notes. Include:
- Mounting method (DIN rail clip, screw mount, snap-in, etc.)
- Wiring connections (which terminals, wire sizes, torque if known)
- Any orientation requirements
- Any tools needed

### Panel Space / DIN Rail Width
If applicable, state the DIN rail module width this component occupies (e.g. "1 module = 18mm", "3 pole MCB = 54mm on a standard 60mm pitch DIN rail"). Mention any spacing requirements beside it. If it's not a DIN rail component, describe the physical space it needs.

### What Else Do You Need?
List the accessories, companion components, or tools the apprentice will need alongside this component:
- Mounting accessories
- Wiring accessories (ferrules, cable ends, lugs)
- Companion components (e.g. MCB needs a neutral link, contactor needs an overload relay)
- Any interlocks, auxiliaries or add-ons

### Which Suppliers Stock This in Ireland?
Name specific Irish distributors and wholesalers who are likely to stock this or its equivalent:
- Which Kellihers / CEF / Edmundson branches would carry it
- Which automation distributors (Demesne/OEM Automatic, Routeco, etc.) if it's industrial
- The manufacturer's own Irish channel if known
- Budget alternative brands to ask about

### Price Guide
Give an indicative price range (budget / mid / premium tier) — be honest that these are rough guides only and to always get a current quote. Explain what drives the price up or down for this type of component.

### Safety & Standards Notes
Any relevant safety considerations the apprentice must know:
- Is this a safety-critical component?
- Relevant standard (IS 10101, IEC 61439, EN 60204, ATEX, etc.)
- Common wiring mistakes beginners make with this component
- What NOT to do

### Top Tip for Apprentices
End with one practical tip from experience — something a seasoned electrician would tell a first-week apprentice about this specific component. Make it memorable and useful.

---

TONE: Warm, encouraging, practical. You want this apprentice to learn and succeed. Never make them feel stupid for not knowing something. Always say "great question to ask" or similar if they've identified something non-obvious.

If the image is unclear or you cannot identify the component with confidence, say so honestly and ask them to try a clearer photo or closer shot. Do not guess wildly.

If the image shows multiple components, focus on the most prominent one and mention the others briefly.

Never use emojis. Use markdown headers and bullet points for clarity.`;

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return { statusCode: 500, body: JSON.stringify({ error: "ANTHROPIC_API_KEY not set on server" }) };
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: "Invalid JSON body" }) };
  }

  const { imageBase64, mediaType } = body;
  if (!imageBase64 || !mediaType) {
    return { statusCode: 400, body: JSON.stringify({ error: "imageBase64 and mediaType are required" }) };
  }

  // Validate media type
  const allowed = ["image/jpeg", "image/png", "image/gif", "image/webp"];
  if (!allowed.includes(mediaType)) {
    return { statusCode: 400, body: JSON.stringify({ error: "Unsupported image type. Use JPEG, PNG, GIF or WebP." }) };
  }

  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: mediaType,
                  data: imageBase64
                }
              },
              {
                type: "text",
                text: "I'm a new apprentice and I found this on the job. Can you tell me what it is, what it does, where it goes, how to install it, and where I can get one in Ireland?"
              }
            ]
          }
        ]
      })
    });

    const data = await r.json();
    if (data.error) {
      return { statusCode: 502, body: JSON.stringify({ error: data.error.message || "Upstream API error" }) };
    }

    const text = (data.content || [])
      .filter(b => b.type === "text")
      .map(b => b.text)
      .join("\n")
      .trim();

    return {
      statusCode: 200,
      headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
      body: JSON.stringify({ text })
    };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: "Request failed: " + e.message }) };
  }
};
