# IstraFlow Demo Kılavuzu

Bu kılavuz, IstraFlow MVP demosunu baştan sona güvenle sunmak için hazırlanmıştır. Tüm akış tarayıcıda çalışır; backend yoktur, veriler `localStorage`'da saklanır ve sayfa yenilemeye dayanıklıdır.

## Hazırlık

```bash
npm install
npm run dev        # http://localhost:5173
```

Uygulama, tohumlanmış **Satın Alma Onay Akışı** ile açılır: Başlangıç → Form → Koşul (toplam ≥ 10.000 ₺) → yüksek tutarda Yönetici + Finans onayı, düşük tutarda tek yönetici onayı → Bitiş.

### Demo personaları

Sol üstteki persona değiştirici üç rolü simüle eder:

| Persona | Rol | Demodaki görevi |
|---|---|---|
| Mert Aydın | Talep Sahibi | Talepleri oluşturur ve durumunu izler |
| Elif Şahin | Yönetici | İlk onay adımını yürütür |
| Zeynep Kaya | Finans Yöneticisi | Yüksek tutarlı taleplerde ikinci onayı verir |

**Demo öncesi temiz başlangıç:** tarayıcıda uygulama açıkken geliştirici konsolunda `localStorage.clear()` yazıp sayfayı yenileyin; tohum verisi sıfırdan yüklenir.

## Senaryo 1 — Düşük tutarlı golden path (tek onay)

1. **Mert Aydın** personasını seçin, **Talepler** görünümüne geçin.
2. **Yeni Talep** → akışı seçip **Devam et** deyin.
3. Formu doldurun: ürün "Klavye", adet 1, birim fiyat 750. **Toplam alanının otomatik hesaplandığını** vurgulayın — hesaplanan toplam koşul eşiğiyle aynı birimdedir.
4. **Talebi Oluştur** → başarı ekranı → **Talep listesine dön**. Talep "Devam ediyor" rozetiyle listededir; detayda işlem geçmişi zaman çizelgesi görünür.
5. Persona değiştiriciden **Elif Şahin**'e geçin — **Onaylar** rozetinde bekleyen onay sayısı görünür.
6. **Onaylar** görünümünde talebi açın; form verilerini ve sıradaki adımı inceleyin. İsteğe bağlı yorum yazıp **Onayla** deyin.
7. "Onay kaydedildi. Talep onaylandı." bildirimi çıkar; talep kutudan düşer.
8. **Talepler** görünümüne dönüp talebi açın: durum **Onaylandı**, zaman çizelgesinde karar Elif Şahin'in adı ve yorumuyla kayıtlıdır.

## Senaryo 2 — Yüksek tutarlı sıralı onay (Yönetici → Finans)

1. Mert Aydın olarak adet 2 × birim fiyat 6.000 ₺ (toplam 12.000 ₺) talebi oluşturun.
2. Elif Şahin olarak Onaylar'da açıp onaylayın — bildirim **"Sıradaki onay: Finans Yöneticisi"** der; talep hâlâ "Devam ediyor".
3. Elif Şahin'in kutusu artık boştur — **rol filtrelemesi** burada görülür: finans adımı yöneticiye gösterilmez.
4. **Zeynep Kaya**'ya geçin; talep onun kutusundadır ve önceki yönetici kararı yorumuyla birlikte detayda görünür.
5. Finans onayını verin → talep tamamlanır. Geçmişte iki onay kaydı sırayla iki ayrı personaya yazılmıştır.

## Senaryo 3 — Red kararı

1. Yeni bir talep oluşturun, Elif Şahin olarak Onaylar'da açın.
2. Reddetme nedenini yorum alanına yazıp **Reddet** deyin — açıklama zorunludur; boş bırakırsanız alan hata verir ve karar kaydedilmez. Onaylarda yorum isteğe bağlıdır.
3. Talep terminal **Reddedildi** durumuna geçer, tüm personaların kutusundan düşer; red kaydı geçmişte görünür.

## Senaryo 4 — Workflow Designer canlılığı

1. **Akış Tasarımı** görünümüne geçin: dot-grid canvas, minimap (sağ alt), solda düğüm paleti.
2. Düğümleri sürükleyin — konumlar kalıcıdır; sayfayı yenileyip gösterin.
3. Bir düğüme tıklayın: yapılandırma paneli açılır. Koşul düğümünde eşiği değiştirin (ör. 10.000 → 5.000), kaydedin.
4. **Düzenlemelerin yalnızca yeni taleplere uygulandığını** söyleyin — yürüyen süreçler gönderim anındaki akış kopyasıyla devam eder (snapshot izolasyonu).

## Senaryo 5 — Doğrulama ve hata dürüstlüğü

1. Designer'da Bitiş düğümünü silmeyi deneyin veya bir bağlantıyı kaldırın: ilgili düğümler invalid duruma geçer, doğrulama panelinde **Hata/Uyarı** etiketli okunabilir mesajlar belirir; panele tıklamak ilgili düğüme odaklanır.
2. Bu durumdayken yeni talep oluşturmayı deneyin — gönderim engellenir ve hatalar açıklamayla listelenir.
3. Değişiklikleri geri almak için tarayıcıda `localStorage.clear()` + yenileme yeterlidir.

## Senaryo 6 — Refresh ve sekme dayanıklılığı

- Onay bekleyen bir talep varken **sayfayı yenileyin**: görünüm, persona, seçim ve tüm süreç durumu korunur.
- İkinci bir sekmede uygulamayı açıp değişiklik yapın: ilk sekme otomatik eşitlenir. Çakışan yazım durumunda uygulama veriyi sessizce ezmez; kullanıcıyı bilgilendirir.

## Mobil / responsive gösterim

Tarayıcıyı 1024px altına daraltın: navigasyon alt çubuğa dönüşür, liste–detay akışı geri düğmeli mobil düzene geçer, designer'da düğüm paleti yatay alt şeride taşınır, yapılandırma paneli tam genişlik sheet olur.

## Sorun giderme

- **Veri sıfırlama:** `localStorage.clear()` + sayfa yenileme her zaman temiz tohum durumuna döner.
- **Eski sürüm verisi:** uygulama, okuyamadığı eski/bozuk veriyi silmeden önce `istraflow:state:orphaned-backup` anahtarına yedekler.
- **Konsol hatası görürseniz:** sayfayı yenileyin; uygulama bozuk durum yerine tohum verisine düşer ve demo kaldığı yerden kurulabilir.

## Demo anlatısında öne çıkarılacaklar

- Görsel tasarımcı gerçekten canlıdır: sürükleme, bağlantı, doğrulama, kalıcılık.
- Onay kutusu role göre filtrelenir; kararlar kişi adıyla denetim izine yazılır.
- Hesaplanan toplam alanı ile koşul eşiği aynı dili konuşur — yönlendirme inandırıcıdır.
- Hata mesajları neyin yanlış olduğunu ve nasıl düzeltileceğini söyler; sistem asla sessiz kalmaz.
