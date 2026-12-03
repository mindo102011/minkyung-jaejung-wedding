// 청첩장에 들어가는 모든 정보는 여기서 수정합니다. (TODO 항목은 실제 정보로 교체)

export const weddingDate = new Date('2027-02-27T15:30:00')

export const couple = {
  groom: { name: '김재정', firstName: '재정', father: '김용학', fatherDeceased: true, mother: '이경민' },
  bride: { name: '최민경', firstName: '민경', father: '최충열', mother: '장영혜' },
}

export const venue = {
  name: '호텔 앙코르 이비스 앰배서더 수원',
  shortName: '이비스 앰배서더 수원', // 표지처럼 좁은 곳에 쓰는 짧은 이름
  hall: '15F 베르사이유 홀',
  address: '경기 수원시 팔달구 권광로 132',
  jibun: '경기 수원시 팔달구 인계동 1132-12번지',
  tel: '031-230-5500',
  // 지도에 표시할 위치 (권광로 132)
  lat: 37.259094,
  lng: 127.031286,
}

// TODO: 네이버 지도 API 키 (네이버 클라우드 플랫폼 > Maps > Application 의 Client ID)
// 비어 있으면 C안에서도 약도 이미지를 대신 보여줌
export const naverMapKeyId = 'kmb5yvf83d'

// 방명록 저장용 Google Apps Script 웹 앱 주소 (apps-script/guestbook.gs 를 배포해서 받은 .../exec 주소)
// 비우면 방명록이 미리보기(새로고침하면 사라짐)로만 동작함
export const guestbookUrl = 'https://script.google.com/macros/s/AKfycbzl1by4b5HFs9xAWVSs4eTxq-lEpNcV3USIWbo8BKAIow7EODPnC3U8nmqPS0oxtUzf/exec'

// 교통편 안내 (필요 없는 항목은 삭제) — **굵게** 표시할 부분은 별표 두 개로 감싸기
export const transport = {
  subway: ['**수인분당선 수원시청역 2번 출구** 도보 3분'],
  bus: [
    { stop: '**수원시청역 2번 출구 벽산그랜드코아** 하차', routes: '13-1, 80, 99-2, 202, 20-2' },
    { stop: '**수원시청역 3번 출구 서울보증보험** 하차', routes: '13-1, 80, 99-2, 202, 20-2' },
  ],
  car: [
    {
      road: '**영동고속도로** (동수원IC - 10분 소요)',
      steps: ['동수원IC - 광주 / 수지방향 P턴', '300M 직진 후 월드컵 경기장 방향 우회전', '수원시청역 사거리 지나 200M 후 좌측'],
    },
    {
      road: '**경부고속도로** (수원IC - 20분 소요)',
      steps: ['수원IC - 수원 방향 좌회전(42번 국도)', '고가도로 밑 공항버스터미널 앞 좌회전', '수원시청역 사거리 지나 200M 후 좌측'],
    },
  ],
  notice: [
    '본 건물 주차장 이용 시 2시간 무료 주차 (입차 시 자동 등록)',
    '**화환은 정중히 사양하며 마음만 감사히 받겠습니다.**',
  ],
}

// 계좌번호 (raw 는 복사될 숫자)
export const accountData = {
  groom: {
    label: '신랑측 계좌번호',
    accounts: [
      { relation: '신랑 혼주', name: couple.groom.mother, bank: 'KB국민', account: '603502-04-075171', raw: '60350204075171' },
      { relation: '신랑', name: couple.groom.name, bank: '새마을금고', account: '9003-2462-2967-6', raw: '9003246229676' },
    ],
  },
  bride: {
    label: '신부측 계좌번호',
    accounts: [
      { relation: '신부 혼주', name: couple.bride.father, bank: '농협', account: '352-0988-4392-33', raw: '3520988439233' },
      { relation: '신부', name: couple.bride.name, bank: '신한', account: '110-412-203185', raw: '110412203185' },
    ],
  },
}
