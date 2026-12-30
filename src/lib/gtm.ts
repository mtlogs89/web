/**
 * Tải Google Tag Manager TRỄ (30/12/2026).
 *
 * Vùng chứa GTM-W9TVBQKV kéo theo GA4 + 4 tài khoản Google Ads + Histats, khoảng 1 MB script, chiếm
 * luồng chính của điện thoại: Lighthouse mobile 75–86 điểm, chặn GTM thì 99–100.
 *
 * - Khách từ quảng cáo (link có gclid, gbraid, wbraid, gad_source, utm_ hoặc đã có cookie _gcl_):
 *   tải ngay khi trang tải xong, vì chuyển đổi Google Ads do GTM tự bắt cú bấm tel:/zalo.me.
 * - Khách khác: 2 giây sau lần chạm/cuộn đầu tiên, hoặc 6 giây sau khi trang tải xong.
 *   Không tải ngay lúc chạm, để cú chạm đó không bị khựng. Bấm gọi/Zalo thì tải liền.
 * Khách không từ quảng cáo mà thoát trong vài giây đầu sẽ không có trong GA4;
 * bộ đo riêng (site-analytics) vẫn đếm đủ.
 *
 * 15 landing tĩnh public/<slug>/index.html chép cùng đoạn mã này — sửa ở đây thì chạy
 * node scripts/dong-bo-gtm-landing.mjs
 */
export const GTM_ID = "GTM-W9TVBQKV";

export const GTM_SCRIPT = `(function(w,d,id){var done=0,t=0;function load(){if(done)return;done=1;w.dataLayer=w.dataLayer||[];w.dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});var j=d.createElement('script');j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+id;d.head.appendChild(j);}
function idle(){if(w.requestIdleCallback)w.requestIdleCallback(load,{timeout:2000});else setTimeout(load,200);}
function loaded(f){if(d.readyState==='complete')f();else w.addEventListener('load',f,{once:true});}
var ad=/[?&](gclid|gbraid|wbraid|gad_source|utm_[a-z]+)=/.test(location.search)||/(^|; )_gcl_(aw|gb|ag)=/.test(d.cookie);
if(ad){loaded(idle);}else{loaded(function(){setTimeout(idle,6000);});['pointerdown','touchstart','keydown','scroll'].forEach(function(e){w.addEventListener(e,function(){if(!t)t=setTimeout(idle,2000);},{passive:true,once:true,capture:true});});}
d.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a');if(a&&/^tel:|zalo\\.me/.test(a.getAttribute('href')||''))load();},true);
})(window,document,'${GTM_ID}');`;
