# OkulPano

Raspberry Pi ve HDMI televizyon için, internet gerektirmeyen modüler okul panosu. Televizyonda yalnızca pano, diğer bilgisayarda şifre korumalı yönetim arayüzü açılır.

Python 3.10+ ve güncel Chromium yeterlidir. Sunucu Python standart kitaplığını, kalıcı veriler SQLite’ı kullanır. `pip install`, Node.js, derleme, CDN veya ücretli API gerekmez. Node.js yalnızca geliştirici testleri içindir.

## Hızlı başlangıç

ZIP’i açın, terminali `okulpano` klasöründe açın:

```bash
python3 server.py
```

Pi üzerindeki tarayıcıda `http://localhost:8080/admin` veya aynı ağdaki bilgisayardan `http://PI_IP_ADRESI:8080/admin` adresini açın. İlk açılışta çok adımlı **ilk kurulum sihirbazı** açılır; yönetici şifresi (en az 6 karakter), okul adı, logo, ekran görünümü, zil saatleri ve isteğe bağlı derslik/nöbet tabloları tek seferde ayarlanır. Kurulum tamamlanana kadar HDMI televizyon ekranında (`/display`) kurulum adresini gösteren bekleme ekranı görünür. İsterseniz kurulum sihirbazını sonradan yeniden açmak için:

```bash
python3 server.py --reset-setup
python3 server.py
```

Alternatif olarak şifreyi terminalden belirlemek için `python3 server.py --set-password` kullanabilirsiniz.

Windows’ta `python3` yerine `python` kullanılabilir. Başlangıç içerikleri, öğretmenler ve derslik kayıtları **örnektir**. Gerçek okul verilerinizi girmeden önce değiştirin. Örnek nöbet çizelgesi ve derslik planı yalnızca hafta içi için tanımlıdır.

| Ekran | Adres |
| --- | --- |
| Pi üzerindeki yönetim | `http://localhost:8080/admin` |
| HDMI televizyon | `http://localhost:8080/display` |
| Aynı ağdaki yönetici bilgisayarı | `http://PI_IP_ADRESI:8080/admin` |

Pi’nin yerel IP adresini `hostname -I` ile öğrenebilirsiniz. Başka bir cihazda yönetim için `http://PI_IP_ADRESI:8080/admin`, TV yayını için `http://PI_IP_ADRESI:8080/display` adresini açın. İlk kurulumun ardından mevcut yönetici şifresiyle ağ üzerinden giriş yapılabilir. Sunucu varsayılan olarak tüm IPv4 ağ arayüzlerinde dinler. Yalnızca cihazın kendisine açmak için `python3 server.py --host 127.0.0.1` kullanın.

## Kullanım

1. Ayarlar’dan okulun adını, logosunu, tema ve zil saatlerini düzenleyin.
2. Derslik planı ve Nöbetçi öğretmenler bölümlerinde kayıt ekleyin veya tablo yükleyin.
3. Pano tasarımcısında widget’ı seçin, sürükleyin, sağ alt köşeden boyutlandırın. Ok tuşlarıyla birer birim taşıma desteklenir. Widget’lar 12 × 8 ızgarada çakışmadan yerleşir.
4. Sağ panelde **İçerik** sekmesinden metin/veri, **Görünüm** sekmesinden renk ve boyut seçin. Artı/eksi düğmeleri boyutu, ok düğmeleri konumu değiştirir. Araç çubuğundaki artı yeni widget, ızgara simgesi hazır yerleşim ekler. Yeni widget için yeterli boş alan bırakın.
5. Sağ üstteki **TV önizleme** simgesi taslağı gösterir. Her yönetim sayfasındaki **Yayınla** düğmesi taslağın tamamını tek işlemde yayınlar. Televizyon en geç 5 saniyede yeni yayını alır.

Sol menü altı net bölümden oluşur (`Pano`, `Derslikler`, `Nöbetçiler`, `Duyurular`, `Medya`, `Ayarlar`). Tasarımcıdaki `+ Widget ekle` düğmesi arama ve kategori filtreli widget kitaplığını açar. Delete seçili widget’ı kaldırır; Ctrl+Z geri alır.

Pano tasarımcısında üstteki sayfa seçiciden 12 sayfaya kadar ekleyebilir, adlandırabilir ve oklarla yayın sırasını değiştirebilirsiniz. Her sayfanın kendi widget yerleşimi vardır. Derslik, nöbet ve duyuru kayıtları sayfalar arasında ortak kullanılır.

TV ekranı her pano sayfasını 40 saniye gösterir. İlk beş kayıt ilk %25 boyunca görünür. %25, %50 ve %75 noktalarında sıradaki grup gelir. Küçük bir widget, alanına göre daha az kayıt gösterir. %100’de sonraki sayfaya geçilir. Tamamlanan renk ekranda kalır ve yeni renk soldan onun üzerine ilerler. Bir sayfaya yeniden gelindiğinde gösterilemeyen kayıtlar sıradaki gruptan devam eder. Duyurular ve fotoğraf slaytları, her çeyrekte bir sonraki öğeye geçer.

Taslaklar otomatik kaydedilir; TV ancak yayınlama işleminden sonra değişir. Aynı taslağı iki yönetici değiştirirse eski sürümün yenisini ezmesi engellenir. Uyarı alan yönetici JSON yedeğini indirip sayfayı yenileyebilir.

## CSV / Excel yükleme

`.xlsx` veya `.csv`, en fazla 8 MB ve 10.000 veri satırı. Excel’in ilk sayfasında veriler bulunmalıdır. Standart satır temelli şablonun yanında okulunuzun **tarihli nöbet matrisi** (`TARİH, GÜN, görev yerleri…`, bir hücrede birden çok öğretmen ve haftalık tekrarlı başlıklar dahil) ile **10 ders saatlik haftalık derslik çizelgesi** (`ALAN, SINIF, PAZARTESİ…CUMA / 1…10`) dosyaları da otomatik tanınır; alt kısımdaki özet/not satırları yok sayılır ve atölye/işletme gibi ortak alanlar birden fazla sınıfa yazılabilir. Eski `.xls` dosyalarını önce `.xlsx` veya CSV olarak kaydedin. Excel formüllerinin son kaydedilmiş hesaplanmış değerleri okunur; sunucu formül hesaplamaz. Excel’in standart 1900 tarih sistemi desteklenir.

`examples/` içinde iki CSV ve iki gerçek XLSX örneği vardır. Tablo araçlarındaki indirme simgesi (**Şablonu indir**) de CSV indirir.

### Derslik planı

| gun | tarih | sinif | ders | derslik | ogretmen |
| --- | --- | --- | --- | --- | --- |
| Pazartesi | | 9/A | 1 | 7 | Ayşe Yılmaz |
| Salı | | 9/A | 1 | 13 | Ayşe Yılmaz |
| | 2026-11-04 | 9/A | 1 | 17 | Ayşe Yılmaz |

`gun` haftalık tekrarı, `tarih` belirli bir günü ifade eder. Tarih varsa gün alanı kullanılmaz. Tarihe özel kayıt, **aynı sınıf ve aynı dersin** haftalık kaydını o gün için değiştirir. Örneğin yukarıdaki çizelgede 9/A pazartesi 7’de, salı 13’te; 4 Kasım’da 17’dedir.

`sinif`, `ders`, `derslik` zorunludur. `ders` 1–12 arasında tam sayı; öğretmen isteğe bağlıdır. `tarih` ISO `YYYY-AA-GG`, `GG.AA.YYYY` veya standart Excel tarih hücresi olabilir. Günler Türkçe yazılır. Türkçe büyük harfli sütun adları da tanınır: `Gün`, `Sınıf`, `Derslik`, `Öğretmen`.

### Nöbet çizelgesi

| gun | tarih | ad | yer |
| --- | --- | --- | --- |
| Pazartesi | | Ayşe Yılmaz | Zemin kat |
| Pazartesi | | Mehmet Demir | Bahçe |

`ad` ve `yer` zorunludur. Nöbet için tarihli kayıt ek bir görev tanımlar; haftalık nöbetçinin değişmesi gerekiyorsa eski haftalık kaydı düzenleyin. Birden çok öğretmen aynı yerde nöbet tutabilir.

Yüklenen dosya önce kontrol edilir ve önizleme gösterilir. Tek bir hatalı satır bile varsa dosya kısmen aktarılmaz. Aynı sınıfın aynı dersteki mükerrer kaydı ve aynı dersliğin aynı gün/derste iki sınıfa atanması engellenir. Tarihe özel değişikliklerin haftalık planla çakışması da kontrol edilir. Aktarımda **ekle** veya **tüm tabloyu değiştir** seçilebilir. Henüz yayınlamadıysanız TV’de eski bilgiler görünür.

## 23 widget türü

| Grup | Widget’lar |
| --- | --- |
| Okul | Derslik planı, boş derslikler, nöbetçi öğretmenler, duyurular, günün özeti, sınav & etkinlik takvimi, iletişim bilgileri, önemli duyuru |
| Zaman | Zil çizelgesi, ders durumu (kalan dakika ve ilerleme), dijital saat, aylık takvim, geri sayım |
| İçerik | Madde listesi (onay kutusu destekli), puan & hedef listesi, günün kavramı, günün sözü (çoklu döngü), serbest metin, sayısal gösterge (hedef çubuklu), hava durumu |
| Medya | Fotoğraf, slayt, sessiz döngü video |

Liste türleri her satır bir öğe olacak şekilde düzenlenir. Uzun derslik, nöbet ve içerik listeleri otomatik sayfalanır. Derslik widget’ı yeterli genişlik ve yüksekliğe sahipse otomatik iki sütuna geçer; daraltıldığında tek sütuna döner. Kapasite widget’ın gerçek alanından hesaplanır. Sağ paneldeki “Sayfa başına üst sınır” bu kapasiteyi sınırlar; yeni derslik widget’larında varsayılan üst sınır 12’dir. Eski kayıtlı yerleşimlerde önceden seçilen sınır korunur. Derslik numaraları ok işareti olmadan gösterilir. Etkinlik/sınav/başarı gibi widget’lar bu sürümde yönetici tarafından girilen metin listeleridir; dış sistem bağlantısı içermez. Hava durumu açıkça **elle girilir**; internet/API bağlantısı yoktur. QR, e-Okul, MEBBİS veya otomatik hava durumu entegrasyonu bu sürüme dahil değildir.

Widget’lar farklı boyutlarda görünümünü uyarlar; çok uzun metinler için daha büyük alan ayırın. TV ekranı 16:9, 4:3 ve dikey 9:16 oranlarını destekler; seçilen oran ekrana sığdırılır, gerekirse kenarlarda siyah alan kalır. Pano döndürme, birden çok sayfa/TV yönetimi ve zamanlanmış yerleşim değişimi bu sürümde yoktur.

## Medya ve yedekleme

PNG, JPEG, WebP, GIF, MP4, WebM; en fazla 25 MB/dosya. Fotoğraf, slayt ve video widget’ında kullanılacak dosyaları sağ panelden seçin. Videolar ses olmadan otomatik döner. Video codec desteği cihazdaki Chromium’a bağlıdır; H.264 MP4 yaygın bir tercihtir. Aynı anda çok sayıda video Pi’yi zorlayabilir.

Arayüzde JSON yedeği yerleşim, kayıt ve medya referanslarını içerir. **Medya dosyalarını içermez.** Tam bir yedek için sunucuyu durdurup bütün `data/` klasörünü kopyalayın:

```bash
sudo systemctl stop okulpano
tar -czf okulpano-data-yedek.tar.gz data
sudo systemctl start okulpano
```

Servis kurulu değilse terminalde çalışan sunucuyu Ctrl+C ile durdurun. `data/` klasörü yönetici şifre özetini ve oturumları da içerir; yedeği koruyun. Başka Pi’ye taşıdıktan sonra `--set-password` eski oturumları kapatır. Kütüphaneden kaldırılan medya, mevcut yayının bozulmaması için diskte tutulur. Bu sürüm otomatik dosya temizleme yapmaz; depolama alanını izleyin.

## Raspberry Pi’de otomatik başlatma

Güncel Raspberry Pi OS **masaüstü** kurulumu ve Chromium kullanın. Klasörü kalıcı bir konuma, örneğin `~/okulpano` içine taşıyın; ardından normal masaüstü kullanıcısıyla:

```bash
bash deploy/install.sh
```

Bu betik yönetici şifresi yoksa sorar, `okulpano.service` kurar ve sunucuyu açılışta başlatır. Mevcut `data/` korunur. Betiği root olarak çalıştırmayın. Servis durumu ve kayıtlar:

```bash
systemctl status okulpano
journalctl -u okulpano -n 50
```

Raspberry Pi OS’un labwc masaüstünde `~/.config/labwc/autostart` dosyasını açın; dosya yoksa oluşturun. Mevcut satırları koruyarak kendi kullanıcı adınız ve gerçek klasör yolunuzla şu satırı ekleyin:

```text
bash /home/KULLANICI/okulpano/deploy/kiosk-start.sh &
```

Masaüstüne otomatik giriş etkin olmalıdır. Ekran kararmasını Raspberry Pi’nin ekran ayarlarından veya `raspi-config` içindeki screen blanking seçeneğinden kapatın. Kiosk betiği sunucunun hazır olmasını bekler ve Chromium’u `/display` sayfasında açar. Tarayıcıyı elle başlatmak için:

```bash
bash deploy/kiosk-start.sh
```

Alt+F4 ile kiosk ekranından çıkabilirsiniz. Eski X11/Wayfire kurulumlarının otomatik başlatma dosyaları farklıdır; labwc satırını körlemesine uygulamayın. Pi’yi kapatmadan önce düzgün kapatma kullanın; SQLite WAL işlemleri kalıcıdır, ani güç kesilmeleri donanım ve dosya sistemi düzeyinde veri kaybına yine yol açabilir.

Resmî başvuru: [Raspberry Pi kiosk rehberi](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/) ve [yapılandırma belgeleri](https://www.raspberrypi.com/documentation/computers/configuration.html).

## Sunucu ayarları (.env)

Port, dinleme adresi veya veri klasörü gibi sunucu ayarları proje kökündeki `.env` dosyasından yönetilebilir. Başlamak için `.env.example` dosyasını `.env` olarak kopyalayıp düzenleyin:

```ini
HOST=0.0.0.0
PORT=8080
DATA_DIR=data
NO_UPDATE_CHECK=false
# UPDATE_REPO=Refedev/okulpano
# UPDATE_BRANCH=main
```

- Öncelik sırası: komut satırı parametresi (`--port`, `--host`, `--data-dir`, `--env-file`) > ortam değişkenleri (`OKULPANO_*` / kısa adlar) > `.env` > varsayılan değerler.
- `deploy/install.sh` dosyası `.env` yoksa `.env.example` içinden oluşturur ve systemd servisini `.env` ayarlarını okuyacak biçimde kurar. `.env` git takibinin dışındadır ve yazılım güncellemelerinde korunur.

## Yazılım güncellemesi

Sunucu her açılışta (arka planda) ve **Ayarlar → Yazılım güncellemesi** bölümündeki **Güncellemeleri denetle** düğmesine basıldığında herkese açık GitHub deposundan (`Refedev/okulpano`, `main` dalı) yeni sürüm olup olmadığını kontrol eder. İnternet yoksa normal şekilde çevrimdışı çalışmaya devam eder.

- **Kullanıcı onayı zorunludur:** Güncelleme hiçbir zaman otomatik olarak yüklenmez; yalnızca yönetici panelinden onay verilip **Evet, güncelle ve yeniden başlat** düğmesine basıldığında uygulanır.
- **Zorla güncelle (Force update):** Yerel dosya değişiklikleri nedeniyle normal güncelleme engellenirse **Zorla güncelle** düğmesi veya onay penceresindeki kutucuk ile yerel kod değişiklikleri görmezden gelinerek uzak dal sürümüne eşitlenir.
- Güncelleme sırasında (zorla güncelleme dahil) `data/` klasöründeki veritabanı, derslik/nöbet kayıtları, medya dosyaları, yönetici şifresi ve `.env` dosyası korunur.
- İşlem bitince sunucu kendini otomatik yeniden başlatır ve açık `/display` TV ekranları yeni sürümü otomatik yükler.
- Eski `install.sh` sürümüyle kurulu Raspberry Pi cihazlarında güncelleme yazma izni için klasörde bir kez `bash deploy/install.sh` komutunu yeniden çalıştırın.

## Ağ düzeni

Önerilen kurulum: Pi ve yönetici bilgisayarı aynı yönlendirici/switch üzerinde; HDMI yalnızca görüntüyü TV’ye taşır. DHCP rezervasyonu ile Pi’ye sabit yerel IP ayırmak yönetimi kolaylaştırır. Yerel sistemin çalışması için internet gerekmez. İlk işletim sistemi ve tarayıcı kurulumu/güncellemeleri internet gerektirebilir.

Doğrudan Ethernet kablosuyla tek bilgisayara bağlantı da mümkündür. Ayrı bir alt ağ seçin; örneğin bilgisayar `192.168.50.1/24`, Pi `192.168.50.2/24`. Bu doğrudan bağlantıda ağ geçidi ve DNS boş kalabilir. Pi’de mevcut arayüz/bağlantı adlarını önce `nmcli device status` ve `nmcli connection show` ile inceleyin; farklı kurulumlarda adlar değiştiği için otomatik ağ değiştiren komut verilmez. Ağ ayarını çalışan bir SSH oturumundan değiştirmek bağlantıyı kesebilir; yerel ekranla ayarlayın.

Sunucu güvenilen okul yerel ağı içindir. Yönetici şifreleri scrypt özeti olarak saklanır; HttpOnly/SameSite oturum çerezi, CSRF kontrolü, giriş deneme sınırı ve dosya türü kontrolü bulunur. Varsayılan HTTP bağlantısı **ağ trafiğini şifrelemez**. İnternete port yönlendirmesiyle açmayın. Uzaktan erişim gerekiyorsa okulun VPN’i veya HTTPS ters vekil ve uygun erişim denetimi kullanın. TV içeriği `/api/board` üzerinden yerel ağdan okunabilir; panoda herkese gösterilebilecek bilgiler bulunsun.

## Modüler geliştirme

```text
server.py           HTTP, oturum, dosya ve yayın uçları
updater.py          GitHub güncelleme denetimi ve güvenli uygulama
storage.py          SQLite ve sürüm kontrollü kayıt
importers.py        CSV/XLSX ve çizelge doğrulama
dist/defaults.js    Widget türleri ve başlangıç verileri
dist/widgets.js     Widget çizim işlevleri
dist/app.js         Yönetim paneli ve yerleşim editörü
dist/setup.js       Çok adımlı ilk kurulum sihirbazı ve TV bekleme ekranı
dist/api.js         Yerel sunucu / tarayıcı demosu veri katmanı
dist/import.js      Tarayıcı demosunun tablo okuyucusu
dist/style.css      Ortak taban ve TV ekranı stilleri
dist/admin.css      İkon ağırlıklı yönetim paneli stilleri
deploy/             Pi servis / kiosk betikleri
tests/              Gerçek HTTP ve içe aktarma testleri
```

Yeni widget için `defaults.js` içindeki kayıt listesine türü ekleyin, `widgets.js` içinde çizimini ve gerekiyorsa `app.js` içinde alanlarını tanımlayın. Sunucudaki `TYPES` izin listesine de ekleyin. Kullanıcı tarafından yüklenen çalıştırılabilir eklenti kodu desteklenmez.

Statik önizleme `dist/` klasöründen sunulduğunda otomatik olarak açıkça etiketlenmiş **demo modunda** çalışır: kayıtlar o tarayıcının localStorage alanındadır. Asıl kurulumda mutlaka `python3 server.py` kullanın; böylece şifre, SQLite ve farklı bilgisayarlardan gerçek veri paylaşımı etkin olur.

Doğrulama:

```bash
python3 -m unittest discover -s tests -v
node --test tests/frontend.test.mjs
```

Raspberry Pi üzerinde gerçek bellek tüketimi, video çözme ve uzun süreli ekran testi bu ortamda ölçülmemiştir. Servis için ek paket olmaması tarayıcının bellek tüketimini ortadan kaldırmaz. Önce okulun gerçek tablosuyla ve TV çözünürlüğünde test edin.
