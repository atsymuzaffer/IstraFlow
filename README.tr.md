<p align="center"><img src="docs/design/assets/istraflow-readme-banner.svg" width="580" alt="IstraFlow"></p>

[English](README.md) · [Canlı demo](https://istraflow.vercel.app/) · [Ekip kurulumu](docs/team.md) · [Sürümler](https://github.com/atsymuzaffer/IstraFlow/releases)

# Görsel süreç tasarımı ve onay yönetimi

IstraFlow ile form oluşturabilir, bir talebi koşullara göre farklı onaylara yönlendirebilir ve karar geçmişini izleyebilirsiniz. Örneğin arıza bildiriminde makine kodunu maskeli olarak alabilir, bakım tarihlerini seçtirebilir ve yalnızca acil bildirimlerde açıklamayı zorunlu tutabilirsiniz.

![Satın alma talebini tutara göre yönlendiren akış](docs/screenshots/team/designer.png)

## Hangi sürümle başlamalı?

| | Tarayıcı demosu | Ekip pilotu |
|---|---|---|
| Kullanım | Örnek satın alma akışı | Şirketinize özel süreç denemeleri |
| Kullanıcılar | Örnek roller arasında geçiş | Kişisel hesaplar ve yetkiler |
| Veriler | Tarayıcıda yerel kayıt | Tek bir ortak SQLite çalışma alanı |
| Başlangıç | [Demoyu açın](https://istraflow.vercel.app/) | [Kurulum kılavuzu](docs/team.md) |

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

Node.js 24 ve npm ile demoyu başlatabilirsiniz.

```sh
git clone https://github.com/atsymuzaffer/IstraFlow.git
cd IstraFlow
npm ci
npm run dev
```

Ekip sürümü için demoyu durdurun. Aynı dizinde Bash ile aşağıdaki komutları çalıştırın. En az 12 karakterlik benzersiz bir parola belirleyin.

```bash
export ISTRA_DB="$HOME/istra.sqlite"
read -rs -p 'Yeni yönetici parolası: ' password
printf '%s' "$password" | npm run team:user -- admin "Sistem Yöneticisi" Admin
unset password
npm run team:build
npm run team:start
```

[Yerel sunucuda](http://127.0.0.1:3100) `admin` hesabıyla oturum açın. Satın alma akışını denemek için talep sahibi, yönetici ve finans yöneticisi hesaplarını ayrı ayrı oluşturun.

Ekip sürümü tek sunucu sürecinde, tek çalışma alanıyla çalışan bir pilottur. Özel ağda deneyin, güncellemeden önce yedek alın ve SQL denemelerinde ayrı test verileri kullanın. [İşletim kılavuzu](docs/team.md) · [Güvenlik](SECURITY.md) · [Katkı rehberi](CONTRIBUTING.md) · [Değişiklikler](CHANGELOG.md)

[MIT lisansı](LICENSE) © 2026 Muzaffer Atasoy. [Üçüncü taraf bildirimleri](THIRD_PARTY_NOTICES.md). Projenin tasarımı ve incelemesi yazara aittir. Uygulama geliştirmede yapay zekâ desteği kullanılmıştır.
