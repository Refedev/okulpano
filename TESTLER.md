# Doğrulama notları

2 Kasım 2026. Bu paket yerel bilgisayar ortamında doğrulanmıştır.

## Otomatik testler

- 16 Python testi: gerçek HTTP üzerinden ilk kurulum, oturum, CSRF, kaynak kontrolü, parola değişikliği, eski sürüm çakışması, taslak/yayın ayrımı, içe aktarma önizlemesinin kayıtları değiştirmemesi, medya imzası, byte-range video servisi ve dosya yolu sınırları.
- CSV ve gerçek XLSX örnekleri: Türkçe sütun adları, tırnaklı CSV alanları, ilk çalışma sayfası, XML ad alanları, ISO tarih hücreleri, sayısal Excel tarihleri, mükerrer kayıtlar ve haftalık/tarihli derslik çakışmaları.
- 8 JavaScript testi: İstanbul saat diliminde gün değişimi, tarihe özel kayıtların haftalık kaydın yerine geçmesi, satır sonu içeren CSV alanları, derslik çakışması ve metinlerin HTML olarak çalıştırılmaması. Ek olarak geniş/dar/kısa derslik widget’larında iki sütun ve sayfalama doğrulanır; tek sayılı kayıtların tüm sayfalarda kayıpsız ve tekrarsız görünmesi kontrol edilir.
- JavaScript sözdizimi ve iki Bash betiği sözdizimi kontrolleri geçti.

Komutlar README içindedir; tüm 24 otomatik test başarılıdır.

## Tarayıcıda kontrol edilenler

- Yönetim tasarımcısı ve ayrı TV ekranı.
- Widget seçimi, başlık düzenleme, otomatik ders seçimi ve yayınlama.
- Kitaplıktaki 28 widget türünün listelenmesi ve saat widget’ının eklenmesi.
- Widget’ın fareyle sürüklenmesi, köşeden boyutlandırılması ve ok tuşuyla taşınması.
- Aynı derslik/saat için çakışma uyarısı ve geçerli yeni kaydın eklenmesi.
- Gerçek XLSX dosyasının 31 geçerli kayıt olarak önizlenmesi ve tabloya aktarılması.
- JSON yedeğinin geri yüklenmesi ve yeni yayının ayrı TV görünümüne yansıması.
- 36 sınıflı örnekte iki sütunda 6 + 6 kayıt, 3 sayfa ve taşmasız görünüm; widget daraltılınca tek sütuna dönüş ve derslik numaralarından okların kaldırılması.
- İkonlu menü, İçerik/Görünüm sekmeleri, artı/eksi boyutlandırma, oklarla konumlandırma, çakışan büyütmenin devre dışı kalması, canlı başlık değişikliği, her sayfadan yayınlama, 28 widget içinde arama, yerleşim seçici ve tema düğmesi.
- 420 piksel genişlikte ayar panelinin alta geçmesi ve yatay taşma olmaması.

Tarayıcı kontrolleri etiketli statik demo veri katmanında yapıldı. Python sunucusunun kimlik doğrulama, SQLite kalıcılık ve yayın uçları gerçek HTTP testleriyle ayrıca doğrulandı.

## Cihaz üzerinde doğrulanması gerekenler

Gerçek Raspberry Pi, HDMI televizyon, video codec/ivmelendirme, systemd/labwc otomatik açılışı ve uzun süreli çalışma bu ortamda test edilemedi. Bellek tüketimi için Pi üzerinde ölçüm yapılmadı. Kurulum rehberini izledikten sonra gerçek okul tablosuyla ekran okunabilirliğini ve açılıştan sonra otomatik başlamayı kontrol edin.
