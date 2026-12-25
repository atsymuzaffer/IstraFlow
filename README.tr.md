<p align="center">
  <img src="docs/design/assets/istraflow-readme-banner.svg" alt="IstraFlow — Make work flow." width="640" />
</p>

<p align="center">
  <strong>Tarayıcıda çalışan görsel iş akışı otomasyonu ve onay yönetimi.</strong>
</p>

<p align="center">
  <a href="https://istraflow.vercel.app/"><img alt="Canlı Demo" src="https://img.shields.io/badge/Canl%C4%B1%20Demo-istraflow.vercel.app-6366F1?style=for-the-badge" /></a>
</p>

<p align="center">
  <strong><a href="https://istraflow.vercel.app/">Canlı demoyu açın</a></strong> — kayıt gerekmez; demo verileri tarayıcınızda saklanır.
</p>

<p align="center">
  <a href="README.md">English version</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img alt="Release v1.0.0" src="https://img.shields.io/badge/release-v1.0.0-6366F1" /></a>
  <a href="LICENSE"><img alt="Lisans: MIT" src="https://img.shields.io/badge/license-MIT-10B981" /></a>
  <img alt="Durum: MVP demosu" src="https://img.shields.io/badge/status-MVP%20demo-10B981" />
  <img alt="React 19.3.1" src="https://img.shields.io/badge/React-19.3.1-149ECA" />
  <img alt="TypeScript 5.9.3" src="https://img.shields.io/badge/TypeScript-5.9.3-3178C6" />
  <img alt="Vite 8.4.2" src="https://img.shields.io/badge/Vite-8.4.2-646CFF" />
  <a href="#test-metodolojisi"><img alt="107 Vitest testi geçiyor" src="https://img.shields.io/badge/Vitest-107%20tests%20passing-10B981" /></a>
  <a href="#test-metodolojisi"><img alt="63 tarayıcı kabul kontrolü geçiyor" src="https://img.shields.io/badge/browser%20matrix-63%20checks%20passing-10B981" /></a>
</p>

## Ekip sürümü

Node.js 24 ve SQLite kullanan [ekip sürümünün kurulum rehberi](docs/team.md)
hesap oluşturmayı, akış yayımlamayı, talep işlemlerini ve bildirimleri anlatır.
Aşağıdaki MVP açıklaması tarayıcıda çalışan herkese açık demoyu kapsar.
Depo testleri için Node.js 24 kullanın.

## Ürün özeti

IstraFlow, görsel iş süreci yönetimi (BPM) ve onay akışı alanında hazırlanmış bir demo uygulamasıdır. Bir satın alma talebinin uçtan uca yaşam döngüsünü — görsel süreç tasarımı, talep gönderimi, koşullu yönlendirme, sıralı onaylar, red kararı ve yürütme takibi — yalnızca tarayıcıda çalışan bir React uygulaması olarak gösterir.

Ürün arayüzü Türkçedir. Mühendislik dokümantasyonu İngilizcedir. Tüm demo verileri yerel olarak tohumlanır ve tarayıcının `localStorage` alanında saklanır; çalışma zamanında backend, kimlik doğrulama katmanı, veritabanı veya harici servis bağımlılığı yoktur.

IstraFlow, bir bitirme projesi ve aynı zamanda spesifikasyon öncelikli, yapay zekâ destekli yazılım geliştirme yaklaşımının portföy kalitesinde bir örneği olarak geliştirildi.

## Hızlı demo

Canlı demo [istraflow.vercel.app](https://istraflow.vercel.app/) adresinde çalışıyor. Kayıt veya backend hesabı gerekmez; canlı uygulama aynı frontend-only MVP sürümüdür ve tüm demo verileri yalnızca tarayıcınızın `localStorage` alanında saklanır.

Satın alma onay senaryosunu deneyin:

1. **Talepler** → **Yeni Talep** yolunu izleyerek bir satın alma talebi gönderin. Toplam ₺10.000 altındaysa tek Yönetici onayına; ₺10.000 ve üzerindeyse Yönetici → Finans Yöneticisi sırasına gider.
2. Persona değiştiriciyi kullanarak **Mert Aydın** (Talep Sahibi), **Elif Şahin** (Yönetici) veya **Zeynep Kaya** (Finans Yöneticisi) rolüne geçin.
3. Yönetici veya Finans Yöneticisi olarak **Onaylar** ekranını açın; isteğe bağlı açıklamayla onaylayın ya da zorunlu açıklamayla reddedin.
4. **Talepler** ekranına dönüp işlem geçmişi zaman çizelgesini inceleyin.

Kalıcılık tarayıcıya yerel olduğu için site verilerini temizlemek veya `localStorage.clear()` çalıştırmak demoyu belirleyici başlangıç durumuna döndürür. Daha ayrıntılı Türkçe anlatım için [docs/demo-klavuzu.md](docs/demo-klavuzu.md) dosyasına bakın.

## Ekran görüntüleri

### Görsel iş akışı tasarımcısı

React Flow canvas'ı ürünün görsel merkezidir: tiplendirilmiş düğümler, dal etiketleri, doğrulama durumu, minimap, düğüm paleti, sürükleme/bağlama düzenlemesi ve satır içi yapılandırma.

![IstraFlow iş akışı tasarımcısı](docs/screenshots/designer-1920x1080.png)

### Talep gönderimi ve takibi

Talep formları, akışın Form düğümünden üretilir. Hesaplanan parasal alanlar kesin ondalık aritmetik kullanır; detay görünümü tüm işlem geçmişini zaman çizelgesi olarak sunar.

![IstraFlow talep formu](docs/screenshots/new-request-form.png)

### Role göre filtrelenen onay kutusu

Onaycılar yalnızca seçili personanın rolüne hedeflenen işleri görür; form verileri, önceki kararlar ve zorunlu red açıklaması aynı ekranda sunulur.

![IstraFlow onay kutusu](docs/screenshots/inbox-finance-detail.png)

<details>
<summary>Responsive mobil tasarımcı</summary>

![IstraFlow responsive tasarımcı](docs/screenshots/verification/responsive-designer-390.png)

</details>

## Temel özellikler

- **Görsel iş akışı tasarımcısı** — Başlangıç, Form, Koşul, Onay ve Bitiş düğümlerini canvas üzerinde ekleme, sürükleme, bağlama, seçme ve silme.
- **Satır içi düğüm yapılandırması** — form alanları, hesaplanan alanlar, koşul kuralları, dal etiketleri, onay rolleri ve düğüm etiketleri canvas'tan ayrılmadan düzenlenir.
- **İş akışı doğrulaması** — yapısal ve yapılandırma hataları tasarımcıda, düğüm panelinde ve talep gönderme akışında gösterilir; geçersiz akışlar yeni talep oluşturamaz.
- **Koşullu yürütme motoru** — sayısal/metinsel koşul yönlendirmesi, deterministik dal seçimi, sıralı onaylar, terminal red ve hata durumları ile döngülere karşı geçiş sınırı.
- **Kesin parasal hesaplamalar** — hesaplanan toplamlar kayan nokta yaklaşımı yerine tam sayı kuruş aritmetiği kullanır.
- **Personaya göre filtrelenen onay kutusu** — demo persona değiştirici; Talep Sahibi, Yönetici ve Finans Yöneticisi perspektifleri için rol bazlı iş kuyruklarını simüle eder.
- **Karar denetim izi** — onay ve red olayları; kişi, açıklama, zaman damgası ve akış konumuyla birlikte salt-ekleme işlem geçmişine yazılır.
- **Akış kopyası izolasyonu** — her yürütme, gönderim anındaki akış grafiğinin değişmez bir kopyasını taşır; tasarımcı düzenlemeleri devam eden talepleri bozmaz.
- **Dayanıklı tarayıcı kalıcılığı** — sürümlenmiş `localStorage` zarfı, hydration doğrulamaları, revizyon korumalı yazımlar, sekmeler arası eşitleme, yazım bozulmalarını yüzeye çıkarma ve yeniden tohumlama öncesi yedekleme.
- **Responsive ve erişilebilir koyu arayüz** — premium dark SaaS tasarım sistemi, klavye etkileşimleri, odak yönetimi, reduced-motion desteği, mobil navigasyon ve özenli boş durumlar.

## Kurulum ve kullanım

### Gereksinimler

- Projenin Vite/Vitest engine aralıklarıyla uyumlu Node.js: `^22.12.0`, `^24.0.0` veya `>=26.0.0`
- npm
- Sistem Chrome veya Edge (yalnızca tarayıcı doğrulama betikleri için; uygulama modern her tarayıcıda çalışır)

### Yerelde çalıştırma

```bash
git clone https://github.com/atsymuzaffer/IstraFlow.git
cd IstraFlow
npm install
npm run dev
```

<http://localhost:5173> adresini açın.

### Üretim derlemesi

```bash
npm run build
npm run preview
```

### Demo verisini sıfırlama

Uygulama demo durumunu tarayıcının `localStorage` alanında saklar. Belirleyici başlangıç durumuna dönmek için uygulama açıkken tarayıcı konsolunda şunu çalıştırın:

```js
localStorage.clear()
```

Ardından sayfayı yenileyin. Okunamayan eski/bozuk veriler sessizce silinmez; yeniden tohumlama öncesinde `istraflow:state:orphaned-backup` anahtarına yedeklenir.

## Demo personaları

Personalar kurgusal demo kimlikleridir; gerçek kullanıcı hesabı değildir.

| Persona | Rol | Demodaki amacı |
| --- | --- | --- |
| Mert Aydın | Talep Sahibi | Satın alma talepleri oluşturur ve durumlarını izler |
| Elif Şahin | Yönetici | İlk onay adımını yürütür |
| Zeynep Kaya | Finans Yöneticisi | Yüksek tutarlı taleplerde ikinci onay adımını yürütür |

Karar yetkisi, seçili personanın rolüne göre motor seviyesinde uygulanır. Talepler listesinin personalar arasında görünür olması, [ADR 0003](docs/adr/0003-persona-visibility-and-comment-semantics.md) içinde belgelenen bilinçli bir MVP demo sadeleştirmesidir.

## Mimari

```mermaid
flowchart LR
  subgraph UI["React adaptör katmanı"]
    Shell["Uygulama kabuğu<br/>navigasyon + persona değiştirici"]
    Designer["DesignerView<br/>React Flow adaptörü"]
    Requests["RequestsView"]
    Inbox["InboxView"]
  end

  subgraph ClientState["Yalnızca arayüz durumu"]
    UIStore["Zustand store<br/>görünüm, persona, seçimler"]
    DomainBinding["useDomainState<br/>servis aboneliği"]
  end

  subgraph Domain["Framework bağımsız domain katmanı"]
    Service["WorkflowService<br/>derin modül + kalıcılık sınırı"]
    Engine["Yürütme motoru<br/>doğrulama + yönlendirme + geçmiş"]
    Seed["Tohum verisi<br/>akış, roller, personalar"]
  end

  Storage[("Tarayıcı localStorage<br/>sürümlenmiş zarf")]

  Shell --> UIStore
  Designer --> Service
  Requests --> Service
  Inbox --> Service
  Service --> Engine
  Seed --> Service
  Service --> Storage
  Service --> DomainBinding
  DomainBinding --> Designer
  DomainBinding --> Requests
  DomainBinding --> Inbox
```

Temel mimari kural, `src/domain/` katmanının framework bağımsız olmasıdır. React bileşenleri okuma modellerini render eder ve niyetleri servise iletir; iş akışı kurallarına sahip değildir. `WorkflowService` derin modül ve test edilebilir sınırdır; yürütme motoru ise saf doğrulama, yönlendirme, durum geçişi ve geçmiş semantiğini taşır.

Bu yapının önemli sonuçları:

- aynı doğrulama çıktısı tasarımcıyı, düğüm yapılandırma panelini ve gönderim engelleyiciyi besler;
- değişmez akış kopyaları, devam eden yürütmeleri sonraki tasarımcı düzenlemelerinden yalıtır;
- gerçek bir backend, görünümler yeniden yazılmadan yerel servis uygulamasının yerini alabilir;
- sekmeler arası kalıcılık React yerine servis katmanının sorumluluğudur.

Ayrıntılı modül haritası ve tasarım kararları için [docs/architecture.md](docs/architecture.md) dosyasına bakın.

## İş akışı yürütme modeli

```mermaid
flowchart LR
  StartNode([Başlangıç]) --> Form["Satın alma talep formu<br/>ürün, adet, birim fiyat, toplam, açıklama"]
  Form --> Condition{"toplam ≥ ₺10.000?"}

  Condition -- otherwise eşik altı --> ManagerLow["Yönetici onayı"]
  ManagerLow --> EndNode([Bitiş / onaylandı])

  Condition -- match eşik ve üzeri --> ManagerHigh["Yönetici onayı"]
  ManagerHigh --> Finance["Finans Yöneticisi onayı"]
  Finance --> EndNode

  ManagerLow -. zorunlu açıklamayla red .-> RejectedNode([Reddedildi / terminal])
  ManagerHigh -. zorunlu açıklamayla red .-> RejectedNode
  Finance -. zorunlu açıklamayla red .-> RejectedNode
```

Yürütme semantiği domain katmanında tanımlıdır:

- Bitiş düğümüne ulaşmak yürütmeyi tamamlar ve talebi `approved` yapar;
- red kararı terminaldir ve talebi `rejected` yapar;
- eşleşen dalı ve varsayılan dalı olmayan koşul, yürütmeyi bekletmek yerine `failed` yapar;
- döngü çizilebilir, ancak geçiş sınırı sonsuz yürütmeyi engeller;
- geçersiz akışlar yürütme başlamadan reddedilir;
- hata durumundaki yürütmeler onay veya red kararı alamaz.

## Teknoloji yığını

| Alan | Teknoloji | Sürüm / rol |
| --- | --- | --- |
| Uygulama framework'ü | React | 19.3.1 |
| Dil | TypeScript | 5.9.3, strict yapılandırma |
| Derleme aracı | Vite | 8.4.2 |
| Canvas | `@xyflow/react` (React Flow) | 13.1.0 |
| Stil | Tailwind CSS | 4.3.5, token tabanlı koyu tema |
| Arayüz durumu | Zustand | 5.1.0, yalnızca görünüm/persona/seçim durumu |
| Animasyon | Motion | 15.0.2, yalnızca durum değişimini açıklayan ölçülü hareket |
| İkonlar | Lucide React | 1.91.0 |
| Tipografi | Fontsource üzerinden Geist Sans | 5.3.1, npm ile self-hosted |
| Birim/domain testleri | Vitest | 5.1.2 |
| Tarayıcı doğrulaması | playwright-core | 1.66.1, sistem Chrome/Edge ile |
| Lint | ESLint + typescript-eslint | ESLint 10.17.0 |
| Kalıcılık | Tarayıcı `localStorage` | sürümlenmiş JSON zarfı |

## Test metodolojisi

IstraFlow birbirini tamamlayan iki doğrulama katmanı kullanır.

### 1. Domain ve birim testleri

Önceden kararlaştırılan test sınırı, framework bağımsız workflow service API'sidir. Testler implementasyon detaylarını değil dış davranışı doğrular: validasyon, yönlendirme, onay kararları, geçmiş olayları, kalıcılık, kopya izolasyonu, grafik düzenleme ve hata semantiği.

```bash
npm run test
```

Güncel sonuç: **3 dosyada 107 Vitest testi ve 4 sunucu testi geçiyor**.

Ek statik doğrulamalar:

```bash
npm run typecheck
npm run lint
npm run build
```

`npm run build`, dokümante edilmiş iki engellemeyen uyarıyla geçer: canvas ağırlıklı ana bundle minify edilmiş halde 587,23 kB (gzip ile 186,77 kB) boyutundadır ve varsayılan 500 kB raporlama eşiğini aşar; Rolldown ayrıca `react-compiler-runtime` içindeki `"use no memo"` modül directive'inin bundle sırasında korunamayabileceğini bildirir. v1.0.0 için mimari bir workaround eklenmedi; bundle splitting gelecek optimizasyon kapsamındadır.

### 2. Tarayıcı doğrulama matrisi

Etkileşimli davranış, `playwright-core` ile gerçek sistem tarayıcısında doğrulanır. Betikler DOM durumunu, geometriyi, `localStorage` içeriğini, klavye davranışını, responsive davranışı, sekmeler arası eşitlemeyi ve konsol hatası olmadığını denetler.

```bash
node scripts/verify-ui.mjs
node scripts/verify-designer.mjs
node scripts/verify-config.mjs
node scripts/verify-validation.mjs
node scripts/verify-requests.mjs
node scripts/verify-inbox.mjs
node scripts/verify-history.mjs
npm run verify:e2e
```

Uçtan uca betik, spesifikasyon kabul matrisidir. Güncel sonuç: **63 kontrol geçti, 0 hata, 0 konsol hatası**. Ekran görüntüsü kanıtları [docs/screenshots/](docs/screenshots/) altında tutulur.

## Yapay zekâ destekli geliştirme metodolojisi

IstraFlow, plansız prompting yerine yapılandırılmış ve spesifikasyon öncelikli bir ajan iş akışıyla geliştirildi:

```text
/grill-with-docs → /to-spec → /to-tickets → /vikunja-workflow → /retro
```

1. Ürün keşfi ve domain dili `GLOSSARY.md`, ADR'ler ve MVP spesifikasyonuyla kayıt altına alındı.
2. Onaylanan spesifikasyon yedi dikey implementasyon ticket'ına bölündü.
3. Her ticket, açık kabul kriterlerine karşı ayrı bir branch'te implemente edildi.
4. Domain davranışı workflow-service sınırında test-first geliştirildi.
5. Her ticket iki eksenli bağımsız incelemeden geçti: belgelenmiş standartlar ve spesifikasyon uyumu.
6. Tarayıcı doğrulama betikleri görsel ve etkileşimsel davranış için tekrarlanabilir kanıt üretti.
7. Yayın hazırlığından önce proje genelindeki hardening incelemesi; kalıcılık, erişilebilirlik, doğrulama, metin ve doğrulama betiği zayıflıklarını kapattı.
8. İnsan onay kapıları korundu: ticket tamamlama, merge, MVP kabulü ve yayın kararı yazarın açık onayını gerektirir.

İlgili kayıtlar:

- [MVP spesifikasyonu](docs/specs/istraflow-mvp-spec.md)
- [Mimari karar kayıtları](docs/adr/)
- [Final inceleme raporu](docs/final-review-report.md)
- [MVP retrospektifi](docs/retrospective.md)
- [Geliştirme iş akışı](docs/agents/development-workflow.md)

## Matt Pocock skill'leri

Repository, [skills-lock.json](skills-lock.json) içinde `6634aff3416b6cd9cc6ac825ab68349096ff35eb` commit'ine sabitlenmiş [mattpocock/skills](https://github.com/mattpocock/skills) kaynağından on iki mühendislik skill'i kullanır:

- `setup-matt-pocock-skills`
- `grill-with-docs`
- `to-spec`
- `to-tickets`
- `implement`
- `tdd`
- `code-review`
- `retro`
- `domain-modeling`
- `codebase-design`
- `grilling`
- `writing-for-agents`

Bu skill'ler MIT lisanslıdır ve lisans dosyaları `.devin/skills/` altındaki kopyalarla birlikte saklanır.

Repository ayrıca `c82f95bc9d46711013adb11f692bcd915f559ce0` commit'ine sabitlenmiş ve Apache-2.0 lisanslı [anthropics/skills](https://github.com/anthropics/skills) kaynağından `frontend-design` skill'ini kullanır. `istraflow-ui` ve `vikunja-workflow` ise bu repository'de sürdürülen projeye özel skill'lerdir.

## Vikunja MCP iş akışı

Geliştirme sırasında issue tracker olarak Vikunja kullanıldı; erişim yerel olarak yapılandırılmış bir Model Context Protocol (MCP) sunucusu üzerinden sağlandı. Public repository iş akışını belgeler ancak özel instance hostname'lerini, pano yapılandırma ID'lerini, token'ları veya credential'ları taşımaz; bu değerler çalışma zamanında yerel MCP yapılandırmasından çözülür.

Tracker iş akışı pano önceliklidir:

1. iş seçmeden önce güncel Vikunja panosunu çöz ve oku;
2. tam olarak bir engellenmemiş implementasyon ticket'ı seç;
3. özel bir `ticket/<id>-<slug>` branch'i oluştur;
4. implemente et, test et, incele ve kanıtları ticket üzerinde raporla;
5. tamamlama ve merge için insan onay kapılarını koruyarak ticket'ı incelemeye taşı.

Ayrıntılı kurallar [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) ve [.devin/skills/vikunja-workflow/SKILL.md](.devin/skills/vikunja-workflow/SKILL.md) dosyalarındadır.

## Proje sınırlamaları

IstraFlow v1.0.0 tamamlanmış bir MVP demo dilimidir; üretim BPM platformu değildir.

- **Yalnızca frontend:** backend API, veritabanı, authentication, authorization sunucusu veya sunucu taraflı audit depolama yoktur.
- **Simüle edilmiş kimlik:** personalar gerçek kullanıcı hesabı değildir; talep sahipliği ve gerçek RBAC gelecek kapsamdadır.
- **Tarayıcıya yerel veri:** veriler tek bir tarayıcı origin'ine ve storage kotasına bağlıdır; cihazlar arasında eşitlenmez.
- **Migration framework yok:** storage sürüm değişimleri migration yerine yedekleyerek yeniden tohumlar.
- **Tek akış arayüzü:** domain modeli koleksiyon taşıyabilir, ancak MVP tek tohum akışıyla gelir; çoklu akış yönetim arayüzü yoktur.
- **Akış sürümleme arayüzü yok:** kopya izolasyonu devam eden yürütmeleri korur, ancak kullanıcıya dönük akış sürümleri implemente edilmemiştir.
- **Yeniden gönderim akışı yok:** MVP'de red terminaldir.
- **BPMN uyumluluğu yok:** düğüm modeli ürüne özeldir; BPMN import/export desteklemez.
- **Yalnızca Türkçe arayüz:** çalışma zamanı i18n framework'ü yoktur.
- **Yalnızca statik demo hosting'i:** Vercel deployment'ı frontend build'ini sunar; backend altyapısı veya sunucu taraflı kalıcılık hâlâ yoktur.

## Gelecek yol haritası

Yol haritası, mevcut servis sınırını koruyacak şekilde yeniden yazım yerine genişletme yaklaşımı izler:

1. **Gerçek backend API** — aynı domain servis sözleşmesinin arkasında yerel kalıcılık implementasyonunu değiştirme. Nihai full-stack seçimi yapılmadı; discovery sırasında ASP.NET Core, EF Core ve PostgreSQL aday yön olarak tartışıldı.
2. **Authentication ve authorization** — personalar yerine gerçek kullanıcılar, birinci sınıf talep sahipliği, rol atamaları ve veri erişim yetkilendirmesi.
3. **Dayanıklı kalıcılık ve migration** — sunucu taraflı depolama, eşzamanlılık kontrolü, audit saklama ve şema migration'ları.
4. **İş akışı yönetimi** — çoklu akışlar, yaşam döngüsü durumları, sürümleme arayüzü, kopyalama ve arşivleme.
5. **Talep operasyonları** — yeniden gönderim, iptal, delegasyon, eskalasyon, yorumlar ve ekler.
6. **Operasyonel görünürlük** — dashboard'lar, SLA göstergeleri, onay darboğazı analitiği ve audit araması.
7. **Bildirimler** — bekleyen onaylar ve terminal kararlar için e-posta veya uygulama içi bildirim.
8. **Teslimat altyapısı** — CI, deployment ortamları, otomatik release kontrolleri ve daha geniş tarayıcı/cihaz kapsamı.
9. **Internationalization** — Türkçe ürün sesini koruyarak arayüz metinlerini yerelleştirilebilir hale getirme.

## Repository haritası

```text
src/
  domain/       framework bağımsız yürütme, doğrulama, servis, tohum verisi, testler
  views/        Designer, Requests ve Inbox görünümleri
  components/   shell, designer, request, inbox, brand ve UI bileşenleri
  state/        Zustand arayüz durumu ve servis bağlantıları
  lib/          biçimlendirme, etiketler, okuma modeli yardımcıları
scripts/        tarayıcı doğrulama ve ekran görüntüsü betikleri
docs/
  specs/        onaylanmış MVP spesifikasyonu
  adr/          mimari karar kayıtları
  agents/       yapay zekâ ajanı iş akışı ve tracker kuralları
  design/       tasarım önizlemesi ve marka varlıkları
  screenshots/  doğrulama kanıtları
.devin/skills/  sabitlenmiş ve projeye özel ajan skill'leri
```

## Lisans

IstraFlow, [MIT Lisansı](LICENSE) ile yayınlanmıştır.

Copyright (c) 2026 Muzaffer Atasoy.

Üçüncü taraf npm bağımlılıklarının çoğu repository'ye vendor edilmez; `package-lock.json` üzerinden kurulur. Doğrudan runtime ve development bağımlılıkları MIT, ISC, Apache-2.0 veya OFL-1.1 kullanır. Kilitli transitive ağaçta ayrıca 0BSD, BlueOak-1.0.0, BSD-2-Clause, BSD-3-Clause, CC-BY-4.0 ve MPL-2.0 bulunur; package metadata'sında GPL, LGPL, AGPL veya bilinmeyen lisans kaydı bulunmadı. Statik tasarım önizlemesi, değiştirilmemiş Geist Sans WOFF2 dosyalarını OFL-1.1 lisans metniyle birlikte `docs/design/assets/fonts/` altında vendor eder. Envanter için [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) dosyasına bakın. Vendor edilen üçüncü taraf ajan skill'leri kendi lisans dosyalarını `.devin/skills/` altında korur.

## Yazar

**Muzaffer Atasoy**

IstraFlow; yazarın ürün yönlendirmesi, incelemesi ve onayıyla, yapay zekâ destekli implementasyon yaklaşımı kullanılarak geliştirildi.
