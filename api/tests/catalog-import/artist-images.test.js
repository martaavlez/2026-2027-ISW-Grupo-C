const {
  createArtistImageFinder,
  htmlToText,
  isCommonsUpload,
  toCredit,
  wikidataIdFrom,
} = require('../../src/catalog-import/artist-images');

const THUMB = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Foto.jpg/500px-Foto.jpg';

function finderWith({ relations, fileName = 'Foto.jpg', info } = {}) {
  const musicBrainz = {
    getArtistUrlRelations: jest.fn().mockResolvedValue(
      relations ?? [
        { type: 'official homepage', url: { resource: 'https://grupo.test' } },
        { type: 'wikidata', url: { resource: 'https://www.wikidata.org/wiki/Q44190' } },
      ],
    ),
  };
  const wikimedia = {
    getImageFileName: jest.fn().mockResolvedValue(fileName),
    getImageInfo: jest
      .fn()
      .mockResolvedValue(
        info === undefined
          ? { url: THUMB, author: '<a href="//x">Ana &amp; Luis</a>', license: 'CC BY-SA 4.0' }
          : info,
      ),
  };
  return { finder: createArtistImageFinder({ musicBrainz, wikimedia }), musicBrainz, wikimedia };
}

test('test_findImage_followsMusicBrainzWikidataAndCommons', async () => {
  const { finder, musicBrainz, wikimedia } = finderWith();

  await expect(finder.findImage('4a8a2c9e-1f0b-4d2e-9c3a-7b5e6d4f3a21')).resolves.toEqual({
    imageUrl: THUMB,
    credit: 'Ana & Luis · CC BY-SA 4.0 · Wikimedia Commons',
  });
  expect(musicBrainz.getArtistUrlRelations).toHaveBeenCalledWith(
    '4a8a2c9e-1f0b-4d2e-9c3a-7b5e6d4f3a21',
  );
  expect(wikimedia.getImageFileName).toHaveBeenCalledWith('Q44190');
  expect(wikimedia.getImageInfo).toHaveBeenCalledWith('Foto.jpg');
});

test('test_findImage_withNewThumbnailHost_acceptsItWithoutTrackingParams', async () => {
  const thumb =
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ec/Queen_%281975%29.jpg/500px-Queen_%281975%29.jpg';
  const { finder } = finderWith({
    info: {
      url: `${thumb}?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail`,
      author: 'Koh Hasebe',
      license: 'Public domain',
    },
  });

  await expect(finder.findImage('0383dadf-2a4e-4d10-a46a-e9e041da8eb3')).resolves.toEqual({
    imageUrl: thumb,
    credit: 'Koh Hasebe · Public domain · Wikimedia Commons',
  });
});

test('test_findImage_withoutWikidataLink_returnsNullWithoutAskingWikimedia', async () => {
  const { finder, wikimedia } = finderWith({ relations: [] });
  await expect(finder.findImage('4a8a2c9e-1f0b-4d2e-9c3a-7b5e6d4f3a21')).resolves.toBeNull();
  expect(wikimedia.getImageFileName).not.toHaveBeenCalled();
});

test('test_findImage_withoutPhotoInWikidata_returnsNull', async () => {
  const { finder } = finderWith({ fileName: null });
  await expect(finder.findImage('4a8a2c9e-1f0b-4d2e-9c3a-7b5e6d4f3a21')).resolves.toBeNull();
});

test.each([
  ['sin información', null],
  ['fuera de Wikimedia', { url: 'https://otra-web.test/foto.jpg', author: 'x', license: 'y' }],
  ['no https', { url: 'http://upload.wikimedia.org/foto.jpg', author: 'x', license: 'y' }],
])('test_findImage_%s_returnsNull', async (_case, info) => {
  const { finder } = finderWith({ info });
  await expect(finder.findImage('4a8a2c9e-1f0b-4d2e-9c3a-7b5e6d4f3a21')).resolves.toBeNull();
});

test('test_wikidataIdFrom_onlyAcceptsRealWikidataUrls', () => {
  expect(
    wikidataIdFrom([{ type: 'wikidata', url: { resource: 'https://www.wikidata.org/wiki/Q1' } }]),
  ).toBe('Q1');
  expect(
    wikidataIdFrom([
      { type: 'wikidata', url: { resource: 'https://www.wikidata.org/wiki/Q1/../../evil' } },
      { type: 'wikidata', url: { resource: 'https://evil.test/wiki/Q2' } },
      { type: 'other', url: { resource: 'https://www.wikidata.org/wiki/Q3' } },
    ]),
  ).toBeNull();
});

test('test_htmlToText_removesTagsAndScripts', () => {
  expect(htmlToText('<span><script>alert(1)</script>Foto de <b>Ana</b>&nbsp;&lt;3</span>')).toBe(
    'alert(1) Foto de Ana <3',
  );
});

test('test_toCredit_isPlainTextAndLimitedTo300', () => {
  expect(toCredit(null, 'CC0')).toBe('CC0 · Wikimedia Commons');
  expect(toCredit('x'.repeat(400), 'CC BY')).toHaveLength(300);
});

test('test_isCommonsUpload', () => {
  expect(isCommonsUpload(THUMB)).toBe(true);
  expect(isCommonsUpload('https://thumb.wikimedia.org/wikipedia/commons/thumb/x.jpg')).toBe(true);
  expect(isCommonsUpload('https://upload.wikimedia.org.evil.test/x.jpg')).toBe(false);
  expect(isCommonsUpload('https://thumb.wikimedia.org.evil.test/x.jpg')).toBe(false);
  expect(isCommonsUpload('https://evil.test/?https://upload.wikimedia.org/x.jpg')).toBe(false);
  expect(isCommonsUpload('no es una dirección')).toBe(false);
  expect(isCommonsUpload('javascript:alert(1)')).toBe(false);
  expect(isCommonsUpload(null)).toBe(false);
});

test('test_findImage_withIdThatIsNotFromMusicBrainz_returnsNullWithoutAsking', async () => {
  const { finder, musicBrainz } = finderWith();

  await expect(finder.findImage('seed-artist-001')).resolves.toBeNull();
  expect(musicBrainz.getArtistUrlRelations).not.toHaveBeenCalled();
});
