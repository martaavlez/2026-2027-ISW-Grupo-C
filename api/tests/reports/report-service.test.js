// Pruebas unitarias de HU-36 · Denunciar una reseña, con el repositorio sustituido.
const { createReportService, parseReport } = require('../../src/reports/report-service');

function serviceWith({
  review = { id: '5', authorId: '2' },
  created = { id: '1', status: 'pending' },
} = {}) {
  const reports = {
    findReportableReview: jest.fn().mockResolvedValue(review),
    createReviewReport: jest.fn().mockResolvedValue(created),
  };
  return { service: createReportService({ reports }), reports };
}

test('test_parseReport_reasonRequired_andCommentForOther', () => {
  expect(parseReport({ reason: 'spam' })).toEqual({ reason: 'spam', comment: null });
  expect(parseReport({ reason: 'other', comment: '  Insulta  ' })).toEqual({
    reason: 'other',
    comment: 'Insulta',
  });
  const bad = (body) => {
    try {
      parseReport(body);
    } catch (error) {
      return error.errors;
    }
    return null;
  };
  expect(bad({})).toEqual({ reason: 'Elige el motivo de la denuncia.' });
  expect(bad({ reason: 'hate' })).toHaveProperty('reason');
  expect(bad({ reason: 'other', comment: '   ' })).toEqual({
    comment: 'Cuéntanos el motivo en el comentario.',
  });
  expect(bad({ reason: 'spam', comment: 'x'.repeat(301) })).toHaveProperty('comment');
  expect(bad({ reason: 'spam', comment: 'a\u0000b' })).toHaveProperty('comment');
  expect(bad({ reason: 'spam', comment: 42 })).toHaveProperty('comment');
  // Los saltos de línea sí valen.
  expect(parseReport({ reason: 'spam', comment: 'a\nb' }).comment).toBe('a\nb');
});

test('test_PA_36_01_report_isPending_andUsesTheTokenUser', async () => {
  const { service, reports } = serviceWith();
  await expect(
    service.reportReview('1', '5', { reason: 'offensive', reporterId: '9' }),
  ).resolves.toEqual({
    status: 'pending',
  });
  expect(reports.createReviewReport).toHaveBeenCalledWith('1', '5', {
    reason: 'offensive',
    comment: null,
  });
});

test('test_PA_36_02_repeated_saysItIsUnderReview', async () => {
  const { service } = serviceWith({ created: null });
  await expect(service.reportReview('1', '5', { reason: 'spam' })).rejects.toMatchObject({
    status: 409,
    errors: { form: 'Ya has denunciado esta reseña. Está en revisión.' },
  });
});

test('test_report_needsLogin_visibleReview_andNotYourOwn', async () => {
  await expect(
    serviceWith().service.reportReview(null, '5', { reason: 'spam' }),
  ).rejects.toMatchObject({ status: 401 });
  await expect(
    serviceWith({ review: null }).service.reportReview('1', '5', { reason: 'spam' }),
  ).rejects.toMatchObject({
    status: 404,
  });
  await expect(
    serviceWith().service.reportReview('2', '5', { reason: 'spam' }),
  ).rejects.toMatchObject({
    status: 400,
    errors: { form: 'No puedes denunciar tu propia reseña.' },
  });
  const { service, reports } = serviceWith();
  await expect(service.reportReview('1', '5 OR 1=1', { reason: 'spam' })).rejects.toMatchObject({
    status: 404,
  });
  expect(reports.findReportableReview).not.toHaveBeenCalled();
});
