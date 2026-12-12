# Hazırladığım bağlam ajanıma yardımcı oluyor mu?

[Agent Lab’i aç](https://vibegraph.vercel.app/?lab=1&lang=tr) · [Türkçe ana sayfa](../README.tr.md) · [English and reproducibility](agent-lab.md)

Kendi projen olmasa da ilk karşılaştırmayı hemen yapabilirsin. **Sonuçlar** sekmesi yerel bir işlemcide alınmış 216 yanıtı gösterir. Sayfayı açınca bir modele istek gönderilmez.

[![Agent Lab’de başarı oranı, ilgili testler ve token tüketimi](screenshots/11-agent-lab-tr.png)](https://vibegraph.vercel.app/?lab=1&lang=tr)

## İlk deneme

1. **Görev** alanında **Sipariş indirimi** seç. Telefonda önce **Filtrele ve indir** düğmesine dokun. İki dosyada da `total` işlevi var. 100 birimlik perakende siparişinin 90’a düşmesi, 299 birimlik kurumsal siparişin ise aynı kalması gerekiyor.
2. Grafikte **Başarı** ve **Test seçimi** arasında geçiş yap. Bir model doğru teste işaret edip yanlış dosyayı değiştirebilir. **Girdi tokenı** ile **Süre** seçenekleri, fazladan talimatların kullanımını ve süresini gösterir.
3. **Tüm eşleşen deneyler** bölümünü aç. Modelleri aynı yanıt biçimi içinde karşılaştır. **Denemeleri tek tek incele** bölümünde yalnızca başarının değiştiği grupları göster. **İstekleri incele** seçeneği, ilgili görevde modele giden metinleri açar.
4. **Deneme bazında karşılaştır** bölümünde A ve B grafikteki iki deneydir. Bu bölümde **Başarı** veya **Test seçimi** ölçütünü seç. Dört sütun yalnız A’nın, yalnız B’nin, ikisinin ya da hiçbirinin başarılı olduğu eşleşmeleri sayar. **Farklı sonuçlar** altında hangi dosya ve değerin veya test yolunun seçildiğini incele. Toplam puanları aynı olan modeller farklı hatalar yapabilir.
5. **JSON** ile seçtiğin ilk deneyin tamamını indir. **.md** ile iki deneyin özetini ve her iki ölçüte göre eşleşme sayılarını kaydet. İkisi de görev filtresinin dışında kalan verileri içerir. Başka gün yeniden karşılaştırmak için her deneyin JSON dosyasını ayrı indirip **Sonuç yükle** ile aç.

## Üç koşul neyi ölçüyor?

| Koşul | Modelin gördüğü |
| --- | --- |
| Yalın istek | Görev, tüm örnek dosyalar, seçenekler ve yanıt kuralları |
| Bağlamla | Aynı içerik ve VibeGraph’ın giriş işlevi için oluşturduğu bağlam notu |
| Bağlam + beceri | Önceki içeriğin tamamı ve [iz sürme becerisinin](../skills/vibegraph-trace/SKILL.md) metni |

Hazır görevler iki arayüz dilinde de aynı İngilizce metni kullanır. Her görevde model tek bir dosya, bir tamsayı ve bir test dosyası seçer. Dört davranış kontrolünün tümünü geçen değişiklik başarılı sayılır. İlgili testi bulmak ayrıca puanlanır. Geçersiz yanıtlar başarısızlık olarak sayılır. VibeGraph modelin ürettiği kodu çalıştırmaz.

**Bağlam eklenince** satırı yalın istekle karşılaştırır. **Beceri eklenince** satırı bağlamlı sonucu temel alır. Önceden başarısız olan bir deneme başarılıysa bir kazanım, tersi durumda bir kayıp yazılır. İki başarısızlık da eşitliktir. Yüzde puan farkı, kazanımlardan kayıpları çıkarıp eşleşen grup sayısına böldüğünde ve 100 ile çarptığında bulunur.

## Kayıtlar ne gösteriyor?

Aşağıdaki sayılar **yalın istek → bağlamla → bağlam + beceri** sırasını izler. Her koşulda sipariş indirimi, CSV satır sınırı ve hatırlatma zamanlaması görevleri üçer kez çalıştırıldı. Başarı ve ilgili test sayıları dokuz üzerinden. Aynı görevin üç tekrarı bağımsız üç proje sayılmaz.

<!-- begin measurements -->
| Model | Yanıt | Başarı | İlgili test | Geçersiz | Toplam girdi | Ortanca süre (sn) |
| --- | --- | --- | --- | --- | --- | --- |
| [Qwen2.5-Coder-7B](../app/lab/samples/qwen-7b.json) | Metin | 6 → 9 → 6 | 9 → 9 → 9 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 25,01 → 30,90 → 40,03 |
| [Qwen2.5-Coder-1.5B](../app/lab/samples/qwen-1.5b.json) | Metin | 3 → 3 → 3 | 4 → 6 → 6 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 5,29 → 6,51 → 8,56 |
| [Qwen2.5-Coder-0.5B](../app/lab/samples/qwen-0.5b.json) | Metin | 2 → 0 → 1 | 3 → 6 → 6 | 1 → 3 → 3 | 3066 → 4260 → 6249 | 2,71 → 3,54 → 5,04 |
| [Granite-4.0-1B](../app/lab/samples/granite-1b.json) | Metin | 0 → 0 → 0 | 0 → 0 → 0 | 9 → 9 → 9 | 2967 → 4161 → 6150 | 3,62 → 6,12 → 8,56 |
| [Qwen2.5-Coder-7B](../app/lab/samples/schema-qwen-7b.json) | Şema | 7 → 7 → 7 | 8 → 9 → 8 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 26,99 → 32,09 → 44,12 |
| [Qwen2.5-Coder-1.5B](../app/lab/samples/schema-qwen-1.5b.json) | Şema | 3 → 3 → 3 | 4 → 5 → 5 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 5,78 → 6,90 → 9,06 |
| [Qwen2.5-Coder-0.5B](../app/lab/samples/schema-qwen-0.5b.json) | Şema | 2 → 0 → 2 | 3 → 6 → 6 | 0 → 0 → 0 | 3066 → 4260 → 6249 | 2,93 → 3,96 → 5,48 |
| [Granite-4.0-1B](../app/lab/samples/schema-granite-1b.json) | Şema | 2 → 3 → 3 | 5 → 6 → 6 | 0 → 0 → 0 | 2967 → 4161 → 6150 | 5,02 → 6,31 → 9,59 |
<!-- end measurements -->

<!-- begin findings -->
Qwen2.5-Coder 7B’ye yanıt biçimini metinle söylediğimizde **üç kazanım da aynı sipariş hatasından geldi**. Yalın istekte model üç kez `store/trade.py` dosyasını seçti. Bağlamla üçünde de `store/pricing.py` dosyasını seçti. Beceriyi eklediğimizde yine üç kez ilk dosyaya döndü. İlgili testi ise her denemede buldu. Dokuz yanıtın toplamında bağlam 1.194, beceri de ek olarak 1.989 girdi tokenı gerektirdi. JSON şemasıyla aynı model üç koşulda da 7/9 aldı.

Granite 4.0 1B’ye JSON biçimini yalnızca metinle anlatınca **27 yanıtın hiçbiri geçerli değildi**. Şemayı açınca 27 yanıtın tamamı geçerli biçimde geldi. Bunlardan sekizi dört kontrolü de geçti. Hiç geçerli yanıt yoksa bağlamın etkisini yorumlamadan önce yanıt biçimini kontrol et.
<!-- end findings -->

**Metinle JSON** seçeneğinde model yanıt biçimini yalnızca talimatlardan öğrenir. **JSON şeması** seçeneği dosya ve test yollarını zaten ekranda verilen seçeneklerle sınırlar, değer olarak tamsayı ister. Hangi yolun ve sayının doğru olduğunu söylemez. **Sağlayıcı JSON** seçeneği destekleyen API’den JSON nesnesi ister. Yanıt biçimi değişince puan da değişebilir.

Bu küçük testler gerçek bir kodlama ajanının dosya arama, araç kullanma veya başarısız denemeden sonra hata ayıklama becerisini ölçmez. Tekrarlar, donanım ve model ayarları sonuçları etkileyebilir. Aynı ölçümü kendi projenin kabul testleriyle doğrula.

## Projen olmadan kendi ajanını dene

1. **Projem → Örneği doldur ve ZIP indir** seç. Kullandığın ajan ve modelin adını yaz. ZIP’i her denemede yeni bir klasöre aç. Python 3.10 veya daha yeni bir sürüm yeterli.
2. **Denemeleri hazırla** düğmesine bas. Her denemede yeni bir ajan oturumu başlat. Sadece o denemenin metnini kopyala. Araçları, izinleri, süre sınırını ve model ayarlarını koru. Ajan aynı beceriyi otomatik yüklüyorsa deney için o kopyayı kapat.
3. Önerilen değişikliği incele. Testlerin ve `check.py` dosyasının korunmuş olduğunu doğrula. Güvendiğin bir ortamda, ZIP’ten çıkan `checkout-lab` klasöründe aşağıdaki komutu çalıştır.

```sh
python -B check.py
```

4. İlk halinde dört kontrolün ikisi başarısız olur. Doğru düzeltmeyle dördü de geçer. Komut aynı klasöre `results.xml` yazar. **JUnit XML oku** ile dosyayı seç. Örnekte dört kontrolün de adı doğrulanır. Farklı testleri olan kendi projen için yeni bir deney başlat. Test seçimini ve ilgisiz kaynak değişikliklerini doğrula. Oluşan raporu ve önbellekleri ek değişiklik olarak sayma.
5. Süreyi gir veya sayacı kullan. Süre aşımını başarısızlık olarak kaydet. Bilmediğin token sayılarını boş bırak. Son denemeden sonra sonuçları kaydet.
6. **Başka bir ajan dene** ile yalnızca ajan ve model adını değiştir. İki çalışmanın görev, sürüm, kabul koşulları, bağlam, beceri ve tekrar sayıları aynıysa sonuçlar birlikte görüntülenebilir.

Buradaki görev 100 birimden başlayan **sabit 10 birim** indirim ve bağımsız bir kurumsal fiyat hesabı içerir. [Diğer sipariş örneği](../tests/MANUAL_TEST_CHECKLIST.md#checkout-regression) yüzde indirim ve kargo hesabıyla çalışan ayrı bir projedir.

## Kendi projenle çalış

Gezginde bir işlevi seç. **Ajan bağlamı hazırla → Bu bağlamı Agent Lab’de karşılaştır** yolunu izle. Görev cümlesi ile bağlam ayrı tutulur. Proje sürümü olarak aynı başlangıç commit’ini kullan. Kabul koşullarını ilk denemeden önce belirle. Her denemeye aynı temiz kopyayla başla.

Testleri bağımsız olarak çalıştır. Örneğin pytest kullanan bir projede `python -m pytest --junitxml=results.xml` ile rapor alabilirsin. Okuyucu en fazla 2 MiB ve 100.000 test kabul eder. Başarısız, hatalı veya atlanmış test varsa başarı kaydedemezsin. Tüm testler geçse bile kabul koşullarının tamamını doğruladığını kontrol et. Yalnızca geçen, başarısız olan ve atlanan test sayıları kaydedilir.

### Daha sonra devam et

- **İlerlemeyi kaydet → Özel dosyayı kaydet** seçeneği ajanı, sürümü, görev metnini, kuralları, bağlamı, beceriyi ve tamamlanan denemeleri içeren özel bir JSON oluşturur. Bu dosya şifresizdir. Son formda henüz kaydetmediğin veriler dahil edilmez.
- **Projem → Deneyi kaydet veya aç** bölümünden özel dosyayı aç. Talimatları gözden geçir. Kaldığın denemeye dön veya önceki puanları taşımadan yeni taslak oluştur.
- Sonuç JSON’u talimatları, kaynak kodunu, test günlüklerini ve ham model yanıtlarını içermez. Yine de model ve sürüm adlarını paylaşmadan önce kontrol et. İçe aktarılan ölçümlerin kaynağı veya ajan oturumunun doğruluğu otomatik olarak kanıtlanamaz.

## Bir sağlayıcıyla çalıştır

Güvendiğin bir VibeGraph kurulumunda **YZ ayarları** üzerinden kişisel anahtarını tanımla. Sunucu yöneticisi yerel Ollama bağlantısını da açabilir. Paylaşılan OpenRouter anahtarı bu deneylerde kullanılamaz.

**Modeli dene** ekranında bir ile üç görev ve her koşul için bir, üç veya beş tekrar seç. Hazır kayıtlarla eşleştirmek için üç görevi, üç tekrarı ve 41 sıralama tohumunu kullan. Bu seçim 27 istektir. Tüm seçeneklerde bir çalışma 3–45 istek gönderir. Yalnızca hazır örnekler kullanılır.

**Kalan kullanımı hesapla** bölümünde milyon token başına USD fiyatlarını gir. Tahmin her dört karakteri bir girdi tokenı sayar ve sağlayıcıya iletilen çıktı sınırının tümünün kullanılacağını varsayar. Gerçek token hesabı ve ücretler değişebilir. Sonuçlarda sağlayıcının verdiği sayılar kullanılır. Eksik fiyat veya token sayısı çizgiyle gösterilir. Önbellek, kademeli fiyat, yerel işlem maliyeti ve ek ücretler kapsam dışıdır.

**Bu istekten sonra dur** ile sıradaki isteğe geçmeden durabilirsin. **Devam et** kalan istekleri çalıştırır. En az bir yanıt tamamlanınca **Model ilerlemesini kaydet** ile dosyaya alabilirsin. Sonra **Duraklatılmış deney aç** düğmesinden geri yükle. Sağlayıcı ve model eşleştikten sonra **Devam et** düğmesine bas. Dosyada anahtar, fiyat veya ham yanıt yoktur. Bağlantı hataları otomatik tekrarlanmaz. Zaman aşımına uğrayan isteği sağlayıcı ücretlendirmiş olabilir.

## Yerel ölçümü tekrarla

[Python kurulumundan](../README.tr.md#kendi-kodunu-bilgisayarında-incele) sonra proje klasöründe aşağıdaki komutları çalıştır. İlki notların güncelliğini kontrol eder. İkincisi hiç model çağırmadan sıralı deney isteklerini yazar.

```sh
python -m tools.build_lab --check
python -m tools.agent_lab --plan --repeats 3 --seed 41 --out ../plan.json
```

[Model dosyaları, sürümler ve CPU komutları](agent-lab.md#reproduce-a-recording) ile [kayıtlı yanıtları puanlama](agent-lab.md#use-an-existing-evaluation-runner) adımları İngilizce rehberde bulunuyor.
