// Fren Backend
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');

const app = express();
app.use(cors());
// YENİ: Devasa mağaza kodlarını anında içeri alabilmesi için limiti 50MB yapıyoruz!
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// --- YENİ EKLENEN KISIM: UptimeRobot ve Tarayıcılar İçin Ana Sayfa ---
app.get('/', (req, res) => {
  res.send('Frenn Backend Aktif ve Uyanik! 🚀');
});

// Bellekte tutulan kısaltılmış linkler havuzu (Geçici Veritabanı)
const linkDatabase = new Map();

// --- 1. SİTEDEN VERİ ÇEKME VE TEMİZLEME SERVİSİ ---
app.post('/api/scrape', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'Link gerekli.' });

  try {
    // Ajan Kimliği: Mağazalar bizi bot sanmasın diye gerçek bir tarayıcı gibi davranıyoruz
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache'
      }
    });

    const $ = cheerio.load(response.data);
    
    // Gelişmiş Tarama (Hem normal hem Zara gibi siteler için)
    let image = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content');
    let title = $('meta[property="og:title"]').attr('content') || $('title').text();
    let price = $('meta[property="product:price:amount"]').attr('content') || $('meta[name="twitter:data1"]').attr('content');
    
    if (!price) {
        const scripts = $('script[type="application/ld+json"]').toArray();
        for (let script of scripts) {
            try {
                const json = JSON.parse($(script).html());
                if (json.offers && json.offers.price) { price = json.offers.price; break; } 
                else if (Array.isArray(json) && json[0]?.offers?.price) { price = json[0].offers.price; break; }
            } catch (e) {}
        }
    }

    // FİYAT TEMİZLİĞİ (Sadece rakamları bırakır)
    let cleanPrice = '';
    if (price) {
        let priceStr = price.toString().replace(/[^0-9.,]/g, ''); 
        let lastComma = priceStr.lastIndexOf(',');
        let lastDot = priceStr.lastIndexOf('.');
        if (lastComma > lastDot) { priceStr = priceStr.replace(/\./g, '').replace(',', '.'); } 
        else if (lastDot > lastComma) { priceStr = priceStr.replace(/,/g, ''); } 
        else if (lastComma !== -1 && lastDot === -1) { priceStr = priceStr.replace(',', '.'); }
        cleanPrice = Math.floor(parseFloat(priceStr)).toString();
    }

    // BAŞLIK TEMİZLİĞİ (SEO çöplerini atar)
    let cleanTitle = title.split(/(\s-\sFiyat|\s\|\s|\s-\sTrendyol|\s-\sHepsiburada|Yorumları)/i)[0].trim();

    res.json({ success: true, title: cleanTitle, image: image, price: cleanPrice });

  } catch (error) {
    // HATA DURUMU: Site tamamen engellerse çökmek yerine manuel giriş için boş veri yolluyoruz
    console.log("Scrape Hatası (Muhtemel Bot Koruması):", url);
    res.json({ success: true, title: '', image: null, price: '' });
  }
});

// --- 2. URL KISALTICI SERVİS ---
app.post('/api/shorten', (req, res) => {
  const { urun, fiyat, resim, id } = req.body;
  
  // Rastgele 6 haneli kısa bir kod oluşturuyoruz (örn: x8k9ma)
  const shortCode = Math.random().toString(36).substring(2, 8);
  
  // Gelen uzun veriyi bu kısa kodla eşleştirip belleğe kaydediyoruz
  linkDatabase.set(shortCode, { urun, fiyat, resim, id });

  // Sadece kısa kodu geri gönderiyoruz
  res.json({ success: true, shortCode });
});

// --- 3. KISA LİNKE TIKLANINCA UYGULAMAYA YÖNLENDİREN SERVİS ---
app.get('/go/:shortCode', (req, res) => {
  const data = linkDatabase.get(req.params.shortCode);
  
  if (!data) {
    return res.send('<h2 style="font-family:sans-serif; text-align:center; margin-top:50px;">Bu istek zaman aşımına uğramış veya geçersiz.</h2>');
  }

  // Veriyi alıp asıl uygulamayı açacak uzun deep linki oluşturuyoruz
  const deepLink = `frenapp://istek?urun=${encodeURIComponent(data.urun)}&fiyat=${data.fiyat}&resim=${encodeURIComponent(data.resim)}&id=${data.id}`;
  
  // Kullanıcının tarayıcısını anında Fren uygulamasına yönlendiriyoruz
  res.redirect(deepLink);
});

// --- 4. YENİ: MOBİL CİHAZDAN GELEN HTML'İ PARÇALAMA SERVİSİ (BOT AŞICI) ---
app.post('/api/parse', (req, res) => {
  const { html, url } = req.body;
  if (!html) return res.status(400).json({ error: 'HTML verisi gerekli.' });

  try {
    const $ = cheerio.load(html);
    
    let image = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content');
    let title = $('meta[property="og:title"]').attr('content') || $('title').text();
    let price = $('meta[property="product:price:amount"]').attr('content') || $('meta[name="twitter:data1"]').attr('content');
    
    if (!price) {
        const scripts = $('script[type="application/ld+json"]').toArray();
        for (let script of scripts) {
            try {
                const json = JSON.parse($(script).html());
                if (json.offers && json.offers.price) { price = json.offers.price; break; } 
                else if (Array.isArray(json) && json[0]?.offers?.price) { price = json[0].offers.price; break; }
            } catch (e) {}
        }
    }

    let cleanPrice = '';
    if (price) {
        let priceStr = price.toString().replace(/[^0-9.,]/g, ''); 
        let lastComma = priceStr.lastIndexOf(',');
        let lastDot = priceStr.lastIndexOf('.');
        if (lastComma > lastDot) { priceStr = priceStr.replace(/\./g, '').replace(',', '.'); } 
        else if (lastDot > lastComma) { priceStr = priceStr.replace(/,/g, ''); } 
        else if (lastComma !== -1 && lastDot === -1) { priceStr = priceStr.replace(',', '.'); }
        cleanPrice = Math.floor(parseFloat(priceStr)).toString();
    }

    let cleanTitle = title;
    if (title) {
        cleanTitle = title.split(/(\s-\sFiyat|\s\|\s|\s-\sTrendyol|\s-\sHepsiburada|Yorumları)/i)[0].trim();
    }

    res.json({ success: true, title: cleanTitle, image: image, price: cleanPrice });
  } catch (error) {
    console.log("Parse Hatası:", error);
    res.json({ success: false });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Fren Backend çalışıyor! Port: ${PORT}`));