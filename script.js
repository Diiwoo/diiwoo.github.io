const lines = [
  "헉헉… 나 왔어! 지각 아니지?",
  "토스트는 아직 따뜻해 🍞",
  "녹차색 상어 샤샤, 오늘도 뛰는 중!",
  "안경은 절대 안 벗어 👓",
  "지우야, 우리 친구 확정이지? 🎉"
];
let index = 0;
const button = document.querySelector("#shasha-button");
const talk = document.querySelector("#shasha-talk");
button?.addEventListener("click", () => {
  index = (index + 1) % lines.length;
  talk.textContent = lines[index];
});
document.querySelector("#year").textContent = new Date().getFullYear();
