import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { readDist } from './helpers/dist.mjs';

const slugs = (await readdir(new URL('../src/content/projects/', import.meta.url)))
  .filter((file) => file.endsWith('.md'))
  .map((file) => file.slice(0, -3));

test('er zijn projecten', () => {
  assert.ok(slugs.length >= 4);
});

test('/projects/ toont elk project', async () => {
  const html = await readDist('projects/index.html');
  for (const slug of slugs) assert.ok(html.includes(`href="/projects/${slug}/"`), slug);
});

// Projecten uit het private repo van de home server.
const privateProjects = ['home-server', 'garagedeur'];

test('een project met een openbaar repo linkt ernaar, een project uit het private repo niet', async () => {
  const withRepo = await readDist('projects/brand-assets/index.html');
  assert.ok(withRepo.includes('href="https://github.com/mvesign/mvesign-brand-assets">Bekijk het repo op GitHub</a>'));
  for (const slug of privateProjects) {
    const html = await readDist(`projects/${slug}/index.html`);
    assert.ok(!html.includes('Bekijk het repo op GitHub'), slug);
  }
});

test('de garagedeur toont de printtekening als bestand in _astro/, met een alt-tekst', async () => {
  const html = await readDist('projects/garagedeur/index.html');
  const img = html.match(/<img\b[^>]*\bsrc="\/_astro\/print[^"]*\.svg"[^>]*>/)?.[0];
  assert.ok(img, 'geen <img> met de printtekening');
  assert.match(img, /\balt="De print van bovenaf: [^"]+"/);
});

test('de teksten uit het private repo noemen geen adressen, mailboxen of secrets', async () => {
  for (const slug of privateProjects) {
    const html = await readDist(`projects/${slug}/index.html`);
    assert.doesNotMatch(html, /\b\d{1,3}(\.\d{1,3}){3}\b/, `${slug}: IP-adres`);
    assert.doesNotMatch(html, /[\w.-]+@mvesign\.com/, `${slug}: mailbox`);
    assert.doesNotMatch(html, /home\.mvesign\.com/, `${slug}: interne domeinnaam`);
    assert.doesNotMatch(html, /!secret|use_address|encryption/, `${slug}: secret of adres uit de firmware`);
  }
});
