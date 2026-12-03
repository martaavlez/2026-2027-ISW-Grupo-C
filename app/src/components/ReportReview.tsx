import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FieldErrors } from '../services/api';
import { reportReview, type ReportReason } from '../services/reports-api';
import { getSession } from '../services/session';
import { fonts, useColors } from '../theme';
import { Button } from './Button';
import { TextField } from './TextField';

const COMMENT_MAX = 300;
const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'offensive', label: 'Ofensiva' },
  { value: 'spam', label: 'Spam' },
  { value: 'inappropriate', label: 'Contenido inapropiado' },
  { value: 'other', label: 'Otro motivo' },
];

type Stage = 'closed' | 'login' | 'form' | 'sent' | 'already' | 'pending';

/**
 * HU-36 · «Denunciar» bajo la reseña de otra persona: se elige el motivo y, si se quiere, se
 * añade un comentario (obligatorio con «Otro motivo»). La denuncia queda pendiente de revisión
 * (PA-36-01); si ya la habías denunciado, se avisa (PA-36-02).
 */
export function ReportReview({
  reviewId,
  username,
  reported = false,
}: {
  reviewId: string;
  username: string;
  /** Ya la habías denunciado: al recargar se sigue viendo que está en revisión. */
  reported?: boolean;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const [stage, setStage] = useState<Stage>(reported ? 'pending' : 'closed');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sending, setSending] = useState(false);

  function open() {
    setStage(getSession() ? 'form' : 'login');
  }

  async function send() {
    const local: FieldErrors = {};
    if (!reason) local.reason = 'Elige el motivo de la denuncia.';
    else if (reason === 'other' && !comment.trim()) {
      local.comment = 'Cuéntanos el motivo en el comentario.';
    }
    const token = getSession()?.token;
    if (!token) {
      setStage('login');
      return;
    }
    if (Object.keys(local).length > 0 || !reason) {
      setErrors(local);
      return;
    }
    setSending(true);
    setErrors({});
    const result = await reportReview(token, reviewId, { reason, comment });
    setSending(false);
    if (result.ok) setStage('sent');
    else if (result.alreadyReported) setStage('already');
    else if (result.needsLogin) setStage('login');
    else setErrors(result.errors);
  }

  if (stage === 'closed') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Denunciar la reseña de @${username}`}
        onPress={open}
        hitSlop={6}
        style={styles.trigger}
      >
        <Text style={[styles.mono, ink]}>DENUNCIAR</Text>
      </Pressable>
    );
  }
  if (stage === 'login') {
    return (
      <Text accessibilityRole="alert" style={[styles.note, ink]}>
        Para denunciar una reseña,{' '}
        <Link href="/acceso" style={[styles.link, { color: colors.accentText }]}>
          inicia sesión
        </Link>
        .
      </Text>
    );
  }
  if (stage === 'pending') {
    return (
      <Text style={[styles.mono, { color: colors.accentText }]}>DENUNCIADA · EN REVISIÓN</Text>
    );
  }
  if (stage === 'sent' || stage === 'already') {
    return (
      <Text accessibilityRole="alert" style={[styles.note, { color: colors.accentText }]}>
        {stage === 'sent'
          ? 'Gracias. Tu denuncia queda pendiente de revisión.'
          : 'Ya has denunciado esta reseña. Está en revisión.'}
      </Text>
    );
  }

  return (
    <View style={[styles.panel, { borderColor: colors.ink, backgroundColor: colors.surface }]}>
      <Text style={[styles.mono, ink]}>¿POR QUÉ DENUNCIAS ESTA RESEÑA?</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Motivo de la denuncia"
        style={styles.reasons}
      >
        {REASONS.map((option) => {
          const selected = reason === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              onPress={() => setReason(option.value)}
              style={[
                styles.reason,
                { borderColor: colors.ink },
                selected ? { backgroundColor: colors.ink } : null,
              ]}
            >
              <Text
                style={[styles.reasonText, { color: selected ? colors.background : colors.ink }]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {errors.reason ? (
        <Text style={[styles.note, { color: colors.accentText }]}>{errors.reason}</Text>
      ) : null}
      <TextField
        label={reason === 'other' ? 'Comentario' : 'Comentario (opcional)'}
        value={comment}
        onChangeText={setComment}
        maxLength={COMMENT_MAX}
        multiline
        numberOfLines={3}
        error={errors.comment}
      />
      {errors.form ? (
        <Text accessibilityRole="alert" style={[styles.note, { color: colors.accentText }]}>
          {errors.form}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="Cancelar"
          variant="secondary"
          disabled={sending}
          onPress={() => {
            setErrors({});
            setStage('closed');
          }}
        />
        <Button label="Enviar denuncia" variant="dark" loading={sending} onPress={send} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: { alignSelf: 'flex-start', marginTop: 8 },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
  note: { fontFamily: fonts.body, fontSize: 14, marginTop: 8 },
  link: { fontFamily: fonts.bodyBold, textDecorationLine: 'underline' },
  panel: { borderWidth: 2, padding: 14, gap: 10, marginTop: 10, maxWidth: 520 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reason: { borderWidth: 2, paddingVertical: 7, paddingHorizontal: 10 },
  reasonText: { fontFamily: fonts.body, fontSize: 14 },
  actions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' },
});
