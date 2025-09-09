const result = /** @eval */ ["A", "B", 42].map(function (x) {
  var name = "_" + x.toString()[0].toLowerCase();
  var y = parseInt(x);
  return y ? y : x;
}); /** @endeval */

console.log(result);
