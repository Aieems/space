const nodemailer = require("nodemailer");

let testTransport = null;

function smtpConfig() {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  };
}

async function transport() {
  const smtp = smtpConfig();
  if (smtp) {
    return { mailer: nodemailer.createTransport(smtp), from: process.env.SMTP_FROM || process.env.SMTP_USER, test: false };
  }
  if (!testTransport) {
    const account = await nodemailer.createTestAccount();
    testTransport = {
      mailer: nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: { user: account.user, pass: account.pass },
      }),
      from: account.user,
    };
  }
  return { ...testTransport, test: true };
}

async function sendResetCode(to, name, code) {
  const box = await transport();
  const info = await box.mailer.sendMail({
    from: `"АстроХаб" <${box.from}>`,
    to,
    subject: "Код для восстановления пароля",
    text: `${name}, код для смены пароля в «АстроХаб»: ${code}\nКод действует 15 минут. Если вы не запрашивали смену, проигнорируйте письмо.`,
    html: `<p>${name}, код для смены пароля в «АстроХаб»:</p><p style="font-size:24px;letter-spacing:4px"><b>${code}</b></p><p>Код действует 15 минут. Если вы не запрашивали смену, проигнорируйте письмо.</p>`,
  });
  return {
    test: box.test,
    previewUrl: box.test ? nodemailer.getTestMessageUrl(info) : "",
  };
}

module.exports = { sendResetCode };
