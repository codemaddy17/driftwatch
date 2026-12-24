import twilio from "twilio";

const client = twilio(process.env.TWILIO_SID, process.env.TWILIO_TOKEN);

export async function text(to: string, body: string) {
  const message = await client.messages.create({ to, from: "+15550000000", body });
  return message.sid;
}
