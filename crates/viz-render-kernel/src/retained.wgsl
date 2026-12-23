struct FrameUniform {
  affine0: vec4<f32>,
  affine1: vec4<f32>,
};

@group(0) @binding(0)
var<uniform> frame: FrameUniform;

struct VertexInput {
  @location(0) position: vec2<f32>,
  @location(1) color: vec4<f32>,
};

struct VertexOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) color: vec4<f32>,
};

fn srgb_to_linear(value: f32) -> f32 {
  if value <= 0.04045 {
    return value / 12.92;
  }
  return pow((value + 0.055) / 1.055, 2.4);
}

@vertex
fn vs_main(input: VertexInput) -> VertexOutput {
  let screen_x =
    frame.affine0.x * input.position.x +
    frame.affine0.z * input.position.y +
    frame.affine1.x;
  let screen_y =
    frame.affine0.y * input.position.x +
    frame.affine0.w * input.position.y +
    frame.affine1.y;

  let clip_x = screen_x / frame.affine1.z * 2.0 - 1.0;
  let clip_y = 1.0 - screen_y / frame.affine1.w * 2.0;

  var output: VertexOutput;
  output.position = vec4<f32>(clip_x, clip_y, 0.0, 1.0);
  output.color = input.color;
  return output;
}

@fragment
fn fs_main(input: VertexOutput) -> @location(0) vec4<f32> {
  let linear = vec3<f32>(
    srgb_to_linear(input.color.r),
    srgb_to_linear(input.color.g),
    srgb_to_linear(input.color.b)
  );
  return vec4<f32>(linear * input.color.a, input.color.a);
}
