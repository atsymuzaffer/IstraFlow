<p align="center"><img src="docs/design/assets/istraflow-readme-banner.svg" width="580" alt="IstraFlow"></p>

[English](README.md) · [Canlı demo](https://istraflow.vercel.app/) · [Team kurulumu](#yerel-kurulum) · [Sürümler](https://github.com/atsymuzaffer/IstraFlow/releases)

# Görsel süreç tasarımı ve onay yönetimi

IstraFlow ile form oluşturabilir, bir talebi koşullara göre farklı onaylara yönlendirebilir ve karar geçmişini izleyebilirsiniz. Örneğin arıza bildiriminde makine kodunu maskeli olarak alabilir, bakım tarihlerini seçtirebilir ve yalnızca acil bildirimlerde açıklamayı zorunlu tutabilirsiniz.

![Satın alma talebini tutara göre yönlendiren akış](docs/screenshots/team/designer.png)

## Hangi sürümle başlamalı?

| | Tarayıcı demosu | Ekip pilotu |
|---|---|---|
| Kullanım | Örnek satın alma akışı | Şirketinize özel süreç denemeleri |
| Kullanıcılar | Örnek roller arasında geçiş | Kişisel hesaplar ve yetkiler |
| Veriler | Tarayıcıda yerel kayıt | Tek bir ortak SQLite çalışma alanı |
| Başlangıç | [Demoyu açın](https://istraflow.vercel.app/) | [Kurulum kılavuzu](#yerel-kurulum) |

Demoda **Talepler → Yeni Talep** üzerinden satın alma talebi gönderin. Yönetici rolüne geçip **Onaylar** ekranını açın. 10.000 TL ve üzerindeki talepler ayrıca finans onayına gider. **Talepler** ekranında kararların geçmişini inceleyin. [Adım adım demo](docs/demo-klavuzu.md)

## Ekip sürümünde neler var?

- Form tasarımcısında birden fazla alanı seçin, genişliklerini birlikte ayarlayın ve telefon veya tablet görünümünü deneyin. Alanları sekmelere ve bölümlere ayırın.
- Hesaplanan tutarlar, veri tabloları, bağlı tarihler ve koşullu zorunluluklar tanımlayın. SQL bağlantılarını sunucuda yönetin.
- Akışın izleyeceği yolu sınayıp sürümü yayımlayın. Açılan kayıt, o andaki akışın kopyasını saklar.
- Paralel inceleme, ilk yanıt veya belirli sayıda onay gibi kurallar kullanın. Bekleyen işleri, düzeltme taleplerini ve ret gerekçelerini takip edin.
- Şirket raporlarından iş yükünü ve gecikmeleri inceleyin. İsterseniz SMTP üzerinden özet bildirimleri etkinleştirin.

![Form tasarımcısında aynı genişliğe getirilen iki alan](docs/screenshots/team/studio-layout.png)

| Talep sahibi | Onaylayan |
|---|---|
| ![Arıza formu](docs/screenshots/team/studio-request.png) | ![Onay ekranı](docs/screenshots/team/studio-approval.png) |

[Telefon görünümü](docs/screenshots/team/studio-mobile.png) · [Giriş maskesi](docs/screenshots/team/studio-mask.png) · [Sipariş tablosu](docs/screenshots/team/order-grid.png) · [Şirket raporları](docs/screenshots/team/performance.png)

## Yerel kurulum

**Yönetim ekranları ve kullanıcı portalı için Team sürümünü başlatın.** Sol altta “Demo personaları” görüyorsanız tarayıcı demosundasınız. CMD’de `Ctrl+C` ile demoyu durdurun.

Git, Node.js 24 ve npm gerekir. İlk kurulumda projeyi indirin. Proje zaten varsa bu adımı atlayıp `IstraFlow` klasörünü açın.

```sh
git clone https://github.com/atsymuzaffer/IstraFlow.git
cd IstraFlow
```

### Team kurulumu

İlk kurulumda ve kodu güncelledikten sonra çalıştırın.

```sh
npm ci
npm run team:build
```

**İlk yönetici hesabı** — Kullandığınız terminale uygun tek bir komut bloğunu çalıştırın. 12–256 karakterlik benzersiz bir parola belirleyin. Mevcut `admin` hesabınız varsa doğrudan başlatma adımına geçin.

#### Windows CMD

Aşağıdaki satırı CMD’ye tek parça olarak yapıştırın. PowerShell parolayı gizli olarak sorar.

```cmd
powershell -NoProfile -Command "$p=Read-Host 'Admin password' -AsSecureString; $OutputEncoding=[Text.UTF8Encoding]::new($false); [Net.NetworkCredential]::new('', $p).Password | node server/user.ts admin 'Local Admin' Admin"
```

#### Bash (Linux / macOS)

```bash
read -rs -p 'Admin password: ' password
printf '%s' "$password" | npm run team:user -- admin "Local Admin" Admin
unset password
```

### Team sürümünü başlatma

Her açılışta aynı klasörde çalıştırın. Varsayılan veritabanı proje klasöründeki `istra.sqlite` dosyasıdır. Daha önce `ISTRA_DB` tanımladıysanız hesap oluştururken ve sunucuyu başlatırken aynı dosya yolunu kullanın.

```sh
npm run team:start
```

Terminali açık tutun. **[Team giriş ekranını açın](http://127.0.0.1:3100)** ve `admin` hesabıyla oturum açın. **Kullanıcılar** bölümünde talep sahibi, yönetici ve finans yöneticisi için ayrı hesaplar oluşturun. İş merkezini görmek için talep sahibi hesabıyla giriş yapın.

### Tarayıcı demosu

Yalnızca demoyu denemek için proje klasöründe `npm ci` ve ardından `npm run dev` çalıştırın. Terminalde yazan adresi açın (genellikle 5173 veya 5174). Demo verileri tarayıcıda tutulur ve Team’e otomatik aktarılmaz.

Ekip sürümü tek sunucu sürecinde, tek çalışma alanıyla çalışan bir pilottur. Özel ağda deneyin, güncellemeden önce yedek alın ve SQL denemelerinde ayrı test verileri kullanın. [İşletim kılavuzu](docs/team.md) · [Güvenlik](SECURITY.md) · [Katkı rehberi](CONTRIBUTING.md) · [Değişiklikler](CHANGELOG.md)

[MIT lisansı](LICENSE) © 2026 Muzaffer Atasoy. [Üçüncü taraf bildirimleri](THIRD_PARTY_NOTICES.md). Projenin tasarımı ve incelemesi yazara aittir. Uygulama geliştirmede yapay zekâ desteği kullanılmıştır.
