import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../engine/api.js';

function smsNumber(contact) {
  if (!contact?.cnicMasked) return null;
  const phone = (contact.phone ?? '').replace(/[\s()-]/g, '');
  if (/^03\d{9}$/.test(phone)) return `+92${phone.slice(1)}`;
  return /^\+?[1-9]\d{8,14}$/.test(phone) ? phone : null;
}

export default function RideMessages({ rideId, role, participantId, contact }) {
  const participant = useMemo(() => ({ rideId, role, participantId }), [rideId, role, participantId]);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const revision = useRef(0);
  const log = useRef(null);
  const number = smsNumber(contact);

  useEffect(() => {
    let active = true;
    let timer;
    async function refresh() {
      if (!sendingRef.current) {
        const current = revision.current;
        try {
          const response = await api.rideMessages(participant);
          if (active && current === revision.current) {
            if (!response.ok) setError(response.error ?? 'Could not load messages.');
            else setMessages(response.messages);
          }
        } catch {
          if (active && current === revision.current) setError('Could not load messages.');
        }
      }
      if (active) timer = setTimeout(refresh, 1500);
    }
    refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [participant]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length]);

  const send = async (event) => {
    event.preventDefault();
    if (!text.trim() || sendingRef.current) return;
    sendingRef.current = true;
    ++revision.current;
    setSending(true);
    setError('');
    try {
      const response = await api.sendRideMessage(participant, text);
      if (!response.ok) {
        setError(response.error ?? 'Could not send your message.');
        return;
      }
      setMessages(response.messages);
      setText('');
    } catch {
      setError('Could not send your message.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <section className="ride-messages" aria-label="Ride messages">
      <div className="panel-head">
        <h4>Ride messages</h4>
        {number && <a className="btn btn-ghost btn-small" href={`sms:${number}`}>Open SMS app</a>}
      </div>
      <div className="ride-message-log" role="log" aria-label="Conversation" ref={log} data-lenis-prevent>
        {messages.length === 0 ? <p className="small muted">No messages yet.</p> : (
          messages.map((message, index) => (
            <div className={`ride-message${message.role === role ? ' is-own' : ''}`} key={`${message.sentAt}-${index}`}>
              <strong className="small">{message.role === role ? 'You' : contact?.name || message.role}</strong>
              <p>{message.text}</p>
            </div>
          ))
        )}
      </div>
      <form className="passenger-review-form" onSubmit={send}>
        <label className="field">
          <span>Message</span>
          <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={300} rows={2} disabled={sending} />
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary btn-small" disabled={sending || !text.trim()}>Send message</button>
      </form>
    </section>
  );
}
