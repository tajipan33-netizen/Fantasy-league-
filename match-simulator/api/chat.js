export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "OPENAI_API_KEY_NOT_CONFIGURED" });
  try {
    const { message, context = {} } = req.body || {};
    if (typeof message !== "string" || !message.trim()) return res.status(400).json({ error: "메시지를 입력해 주세요." });
    if (message.length > 30000) return res.status(413).json({ error: "한 번에 입력할 수 있는 전술 문서가 너무 깁니다." });
    const schema = {
      type: "object", additionalProperties: false,
      properties: {
        reply: { type: "string" },
        intent: { type: "string", enum: ["chat","setup","tactics","lineup","kickoff","advance","halftime","second_half","finish","substitute","status","clarify"] },
        home: { type: ["string","null"] }, away: { type: ["string","null"] },
        formationHome: { type: ["string","null"] }, formationAway: { type: ["string","null"] },
        styleHome: { type: ["string","null"], enum: ["possession","counter","direct","balanced",null] },
        styleAway: { type: ["string","null"], enum: ["possession","counter","direct","balanced",null] },
        pressHome: { type: ["string","null"], enum: ["high","medium","low",null] },
        pressAway: { type: ["string","null"], enum: ["high","medium","low",null] },
        buildHome: { type: ["string","null"], enum: ["short","direct",null] },
        buildAway: { type: ["string","null"], enum: ["short","direct",null] },
        tacticalInstructionsHome: { type: "string" },
        tacticalInstructionsAway: { type: "string" },
        lineupHome: { type: "array", items: { type: "object", additionalProperties: false, properties: { name:{type:"string"}, position:{type:"string"}, number:{type:["string","null"]}, role:{type:"string"} }, required:["name","position","number","role"] } },
        lineupAway: { type: "array", items: { type: "object", additionalProperties: false, properties: { name:{type:"string"}, position:{type:"string"}, number:{type:["string","null"]}, role:{type:"string"} }, required:["name","position","number","role"] } },
        substitutionOut: { type: ["string","null"] }, substitutionIn: { type: ["string","null"] }
      },
      required: ["reply","intent","home","away","formationHome","formationAway","styleHome","styleAway","pressHome","pressAway","buildHome","buildAway","tacticalInstructionsHome","tacticalInstructionsAway","lineupHome","lineupAway","substitutionOut","substitutionIn"]
    };
    const instructions = `You are NFTA, a Korean football match tactical assistant. Understand long free-form tactical plans in Korean or English. Preserve the manager's exact instructions, formations, player roles, pressing triggers, phases, set pieces, substitution rules and club identity. Do not invent players, ratings, ages, shirt numbers, or facts. The message may contain a complete plan and a lineup. Extract only information explicitly provided. If the user has not clearly specified a match action, use intent chat/setup/tactics/lineup/clarify as appropriate. Do not start a match unless explicitly told to. If club name and lineup team name conflict, ask for clarification in reply and use intent clarify; do not silently merge. For player data, only return player names, positions, shirt numbers and roles; do not invent OVR/age/condition. Map styles: possession/short passing = possession, counterattack = counter, direct = direct, otherwise balanced. Press intensity: high/press immediately = high, low = low, normal/mid block = medium. Build: short pass = short, long/direct = direct. tacticalInstructions fields must retain a concise but comprehensive tactical summary, not discard the detailed plan. Return Korean reply. Current match context: ${JSON.stringify(context)}`;
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + process.env.OPENAI_API_KEY },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6.2-astra",
        instructions,
        input: message,
        text: { format: { type: "json_schema", name: "nfta_match_instruction", strict: true, schema } },
        max_output_tokens: 5000
      })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "OpenAI API 요청에 실패했습니다." });
    const output = (data.output || []).flatMap(x => x.content || []).find(x => x.type === "output_text")?.text;
    if (!output) return res.status(502).json({ error: "AI 응답을 읽을 수 없습니다." });
    return res.status(200).json(JSON.parse(output));
  } catch (error) {
    console.error("NFTA AI error:", error);
    return res.status(500).json({ error: "AI 요청 처리 중 오류가 발생했습니다." });
  }
}