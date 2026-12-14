"use client";

import { useState } from "react";
import { Download, Forward, ImageIcon, Reply, ReplyAll } from "lucide-react";

import { BASE, fullOf, nameOf, size, type Mail, type Person } from "./mail-api";
import type { Draft } from "./compose";

/** A received message is shown in a locked frame: no script runs, and nothing is fetched from outside until asked. */
function frameDocument(html: string, images: boolean) {
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? " https: http:" : ""}; font-src data:`;
  const safe = html.replace(/<meta[^>]+http-equiv\s*=\s*["']?refresh[^>]*>/gi, "");
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>body{margin:0;font:14px/1.5 Arial,sans-serif;color:#202124;word-wrap:break-word}img{max-width:100%;height:auto}</style>${safe}`;
}

const prefixed = (prefix: string, subject: string) => (subject.toLowerCase().startsWith(prefix.toLowerCase()) ? subject : `${prefix} ${subject}`);

function answer(mail: Mail, account: string, all: boolean): Draft {
  const mine = account.toLowerCase();
  const main: Person[] = mail.replyTo.length ? mail.replyTo : mail.from;
  // Replying to a message the shop sent goes to the people it was sent to.
  const to = main.every((p) => p.address.toLowerCase() === mine) ? mail.to : main;
  const others = all ? [...mail.to, ...mail.cc].filter((p) => p.address.toLowerCase() !== mine && !to.some((t) => t.address === p.address)) : [];
  const when = mail.date ? new Date(mail.date).toLocaleString("fr-FR") : "";
  return {
    to: to.map((p) => p.address).join(", "),
    cc: others.map((p) => p.address).join(", "),
    subject: prefixed("Re:", mail.subject),
    text: `\n\nLe ${when}, ${nameOf(mail.from[0])} a écrit :\n${mail.text.split("\n").map((line) => `> ${line}`).join("\n")}`,
    inReplyTo: mail.messageId,
    references: `${mail.references} ${mail.messageId}`.trim(),
  };
}

const forward = (mail: Mail): Draft => ({
  to: "",
  cc: "",
  subject: prefixed("Tr:", mail.subject),
  text: `\n\n---------- Message transféré ----------\nDe : ${mail.from.map(fullOf).join(", ")}\nObjet : ${mail.subject}\nÀ : ${mail.to.map(fullOf).join(", ")}\n\n${mail.text}`,
});

export function Reader({ mail, folder, account, onCompose }: { mail: Mail; folder: string; account: string; onCompose: (draft: Draft) => void }) {
  const [images, setImages] = useState(false);
  const sender = mail.from[0];
  const remote = Boolean(mail.html && /(src|background)\s*=\s*["']?https?:|url\(\s*["']?https?:/i.test(mail.html));

  return (
    <article className="gm-reader">
      <h2>{mail.subject || "(sans objet)"}</h2>
      <div className="gm-sender">
        <span className="gm-avatar" aria-hidden="true">{nameOf(sender).charAt(0).toUpperCase()}</span>
        <div>
          <p>
            <strong>{nameOf(sender)}</strong> <small>{sender?.address}</small>
          </p>
          <small>
            À {mail.to.map(nameOf).join(", ") || "(destinataires masqués)"}
            {mail.cc.length ? `, copie à ${mail.cc.map(nameOf).join(", ")}` : ""}
          </small>
        </div>
        <time>{mail.date ? new Date(mail.date).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : ""}</time>
      </div>

      {remote && !images ? (
        <button type="button" className="gm-images" onClick={() => setImages(true)}>
          <ImageIcon size={16} aria-hidden="true" /> Les images externes sont bloquées. Les afficher
        </button>
      ) : null}

      {mail.html ? (
        <iframe title="Contenu du message" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={frameDocument(mail.html, images)} />
      ) : (
        <pre>{mail.text || "(message vide)"}</pre>
      )}

      {mail.attachments.length ? (
        <ul className="gm-files">
          {mail.attachments.map((file) => (
            <li key={file.index}>
              <a href={`${BASE}/messages/${mail.uid}/attachments/${file.index}?folder=${encodeURIComponent(folder)}`} download={file.name}>
                <Download size={14} aria-hidden="true" /> {file.name} <small>{size(file.size)}</small>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="gm-answers">
        <button type="button" onClick={() => onCompose(answer(mail, account, false))}><Reply size={16} /> Répondre</button>
        {mail.to.length + mail.cc.length > 1 ? (
          <button type="button" onClick={() => onCompose(answer(mail, account, true))}><ReplyAll size={16} /> Répondre à tous</button>
        ) : null}
        <button type="button" onClick={() => onCompose(forward(mail))}><Forward size={16} /> Transférer</button>
      </div>
      {mail.attachments.length ? <p className="gm-note">Transférer ne reprend pas les pièces jointes : téléchargez-les puis joignez-les.</p> : null}
    </article>
  );
}
